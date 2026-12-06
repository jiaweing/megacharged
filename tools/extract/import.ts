import { resolve } from "node:path";

import { LOCAL_DATABASE_URL } from "@mocodb/db/local";
import mongoose from "mongoose";

import { optionalArg, requireArgs } from "./src/args";
import { ExtractedData } from "./src/import/load";
import { prepareImport, publishImport } from "./src/import/pipeline";

const USAGE =
	"bun tools/extract/import.ts --data <folder written by run.ts> --version <game version> [--art-dir <folder the server serves art from>]";

const argv = process.argv.slice(2);
const args = requireArgs(argv, ["data", "version"], USAGE);
const artDir = optionalArg(argv, "art-dir") ?? process.env.ART_DIR;
const data = new ExtractedData(resolve(args.data));
if (data.manifest.gameVersion !== args.version) {
	throw new Error(
		`--version ${args.version} does not match the extracted data (${data.manifest.gameVersion})`
	);
}

const prepared = prepareImport(data);
if (prepared.art && !artDir) {
	throw new Error(`art found but no --art-dir or ART_DIR\nusage: ${USAGE}`);
}

await mongoose.connect(process.env.DATABASE_URL ?? LOCAL_DATABASE_URL);
try {
	const { art, store } = await publishImport(prepared, { artDir });
	const lines = Object.entries(store.counts).map(
		([kind, count]) =>
			`${kind}: ${count} records, ${store.releasedCounts[kind as keyof typeof store.counts] ?? 0} released`
	);
	if (art && artDir) {
		const withArt = prepared.build.entities.filter((e) => e.released && e.art);
		const withModel = withArt.filter((e) => e.art?.model);
		lines.push(
			`${withArt.length} released records with art, ${prepared.ui.length} UI pictures`,
			`${withModel.length} released records with a 3D model`,
			`art files: ${art.copied} copied, ${art.present} already in ${resolve(artDir)}, ${art.removed} no longer used removed`
		);
	} else {
		lines.push("no art/manifest.json: art not linked (run art.ts first)");
	}
	process.stdout.write(
		[
			`imported ${store.gameVersion}`,
			...lines,
			`${store.images} map images`,
			"",
		].join("\n")
	);
} finally {
	await mongoose.disconnect();
}
