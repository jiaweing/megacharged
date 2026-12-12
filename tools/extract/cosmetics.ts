import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { openApkSource } from "./src/apk-source";
import { requireArgs } from "./src/args";
import { COSMETICS_TABLE } from "./src/cosmetics";
import { type ExtractManifest, extractCosmetics } from "./src/extract";

/**
 * Adds tables/cosmetics.json to a folder run.ts wrote before the extract
 * read cosmetics, from the same APK, and lists it in its manifest. A new
 * extract writes it by itself.
 */

const USAGE =
	"bun tools/extract/cosmetics.ts --apk <apk, apkm, xapk or folder of split apks> --data <folder written by run.ts>";

const args = requireArgs(process.argv.slice(2), ["apk", "data"], USAGE);
const out = resolve(args.data);
const manifestPath = join(out, "manifest.json");
const manifest = JSON.parse(
	readFileSync(manifestPath, "utf8")
) as ExtractManifest;
const source = await openApkSource(resolve(args.apk), join(out, "_apks"));
try {
	manifest.tables = manifest.tables.filter((name) => name !== COSMETICS_TABLE);
	const failures = manifest.failures.length;
	extractCosmetics({ manifest, out, source });
	writeFileSync(manifestPath, JSON.stringify(manifest));
	const rows = JSON.parse(
		readFileSync(join(out, "tables", `${COSMETICS_TABLE}.json`), "utf8")
	) as unknown[];
	process.stdout.write(
		`${rows.length} cosmetics written, ${manifest.failures.length - failures} failures\n`
	);
} finally {
	source.close();
}
