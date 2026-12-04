import { resolve } from "node:path";

import { LOCAL_DATABASE_URL } from "@mocodb/db/local";
import mongoose from "mongoose";

import { requireArgs } from "./src/args";
import { buildImport } from "./src/import/build";
import { ExtractedData } from "./src/import/load";
import { storeVersion } from "./src/import/store";

const USAGE =
	"bun tools/extract/import.ts --data <folder written by run.ts> --version <game version>";

const args = requireArgs(process.argv.slice(2), ["data", "version"], USAGE);
const data = new ExtractedData(resolve(args.data));
if (data.manifest.gameVersion !== args.version) {
	throw new Error(
		`--version ${args.version} does not match the extracted data (${data.manifest.gameVersion})`
	);
}

const build = buildImport(data);
await mongoose.connect(process.env.DATABASE_URL ?? LOCAL_DATABASE_URL);
try {
	const summary = await storeVersion(
		build,
		args.version,
		data.manifest.contentVersion
	);
	const lines = Object.entries(summary.counts).map(
		([kind, count]) =>
			`${kind}: ${count} records, ${summary.releasedCounts[kind as keyof typeof summary.counts] ?? 0} released`
	);
	process.stdout.write(
		[
			`imported ${summary.gameVersion}`,
			...lines,
			`${summary.images} map images`,
			"",
		].join("\n")
	);
} finally {
	await mongoose.disconnect();
}
