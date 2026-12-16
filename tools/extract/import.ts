import { resolve } from "node:path";

import { LOCAL_DATABASE_URL } from "@mocodb/db/local";
import { parseReleaseDay } from "@mocodb/game-data/release-dates";
import mongoose from "mongoose";

import { optionalArg, requireArgs } from "./src/args";
import { ALLOW_LARGE_PRUNE, describePrune } from "./src/import/art-store";
import { ExtractedData } from "./src/import/load";
import { prepareImport, publishImport } from "./src/import/pipeline";
import { withImportLog } from "./src/import/run-log-store";
import { heldKeys, loadLiveSnapshot } from "./src/update/live";

const WITHOUT_MODELS = "--without-models";
const USAGE = `bun tools/extract/import.ts --data <folder written by run.ts> --version <game version> [--art-dir <folder the server serves art from>] [--released <store release day, YYYY-MM-DD>] [${WITHOUT_MODELS}] [${ALLOW_LARGE_PRUNE}]`;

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

await mongoose.connect(process.env.DATABASE_URL ?? LOCAL_DATABASE_URL);
try {
	const { art, prepared, store } = await withImportLog(
		{ gameVersion: args.version, tool: "import.ts" },
		async (log) => {
			/* Records keep the addresses they have on the live site, and held ones stay held. */
			const live = await loadLiveSnapshot();
			const built = prepareImport(data, {
				keepHeld: heldKeys(live),
				keepSlugs: live?.records,
				requireModels: !argv.includes(WITHOUT_MODELS),
			});
			if (built.art && !artDir) {
				throw new Error(
					`art found but no --art-dir or ART_DIR\nusage: ${USAGE}`
				);
			}
			await log.compare(built);
			const published = await publishImport(built, {
				allowLargePrune: argv.includes(ALLOW_LARGE_PRUNE),
				artDir,
				onPrunePlan: (plan) => process.stdout.write(`${describePrune(plan)}\n`),
				releasedAt,
			});
			return { ...published, prepared: built };
		}
	);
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
			`${store.changes} released records added, changed or removed against the version before`,
			"",
		].join("\n")
	);
} finally {
	await mongoose.disconnect();
}
