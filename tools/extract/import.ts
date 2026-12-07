import { resolve } from "node:path";

import { LOCAL_DATABASE_URL } from "@mocodb/db/local";
import { parseReleaseDay } from "@mocodb/game-data/release-dates";
import mongoose from "mongoose";

import { optionalArg, requireArgs } from "./src/args";
import {
	linkEntityArt,
	loadArtManifest,
	loadModelManifest,
	neededFiles,
	requireModelManifest,
	uiArt,
} from "./src/import/art-links";
import {
	copyArtFiles,
	otherVersionFiles,
	pruneArtFiles,
	storeUiArt,
} from "./src/import/art-store";
import { buildImport } from "./src/import/build";
import { ExtractedData } from "./src/import/load";
import { storeVersion } from "./src/import/store";

const WITHOUT_MODELS = "--without-models";
const USAGE = `bun tools/extract/import.ts --data <folder written by run.ts> --version <game version> [--art-dir <folder the server serves art from>] [--released <store release day, YYYY-MM-DD>] [${WITHOUT_MODELS}]`;

const argv = process.argv.slice(2);
const args = requireArgs(argv, ["data", "version"], USAGE);
const artDir = optionalArg(argv, "art-dir") ?? process.env.ART_DIR;
const releasedText = optionalArg(argv, "released") ?? "";
const releasedAt = parseReleaseDay(releasedText);
if (argv.includes("--released") && !releasedAt) {
	throw new Error(
		`--released needs a calendar day as YYYY-MM-DD, got "${releasedText}"\nusage: ${USAGE}`
	);
}
const data = new ExtractedData(resolve(args.data));
if (data.manifest.gameVersion !== args.version) {
	throw new Error(
		`--version ${args.version} does not match the extracted data (${data.manifest.gameVersion})`
	);
}

const build = buildImport(data);
const art = loadArtManifest(data.dir);
const ui = art ? uiArt(data, art) : [];
if (art) {
	if (art.gameVersion !== args.version) {
		throw new Error(
			`art/manifest.json is for ${art.gameVersion}, not ${args.version}`
		);
	}
	if (!artDir) {
		throw new Error(`art found but no --art-dir or ART_DIR\nusage: ${USAGE}`);
	}
	const models = requireModelManifest(
		loadModelManifest(data.dir),
		args.version,
		argv.includes(WITHOUT_MODELS)
	);
	linkEntityArt(data, art, build.entities, models);
}

await mongoose.connect(process.env.DATABASE_URL ?? LOCAL_DATABASE_URL);
try {
	const summary = await storeVersion(
		build,
		args.version,
		data.manifest.contentVersion,
		{ releasedAt }
	);
	const lines = Object.entries(summary.counts).map(
		([kind, count]) =>
			`${kind}: ${count} records, ${summary.releasedCounts[kind as keyof typeof summary.counts] ?? 0} released`
	);
	if (art && artDir) {
		await storeUiArt(args.version, ui);
		const needed = neededFiles(build.entities, ui);
		const files = copyArtFiles(data.dir, resolve(artDir), needed);
		const keep = new Set([
			...needed,
			...(await otherVersionFiles(args.version)),
		]);
		const removed = pruneArtFiles(resolve(artDir), keep);
		const withArt = build.entities.filter((e) => e.released && e.art);
		const withModel = withArt.filter((e) => e.art?.model);
		lines.push(
			`${withArt.length} released records with art, ${ui.length} UI pictures`,
			`${withModel.length} released records with a 3D model`,
			`art files: ${files.copied} copied, ${files.present} already in ${resolve(artDir)}, ${removed} no longer used removed`
		);
	} else {
		lines.push("no art/manifest.json: art not linked (run art.ts first)");
	}
	process.stdout.write(
		[
			`imported ${summary.gameVersion}`,
			...lines,
			`${summary.images} map images`,
			`${summary.changes} released records added, changed or removed against the version before`,
			"",
		].join("\n")
	);
} finally {
	await mongoose.disconnect();
}
