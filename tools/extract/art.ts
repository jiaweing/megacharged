import { join, resolve } from "node:path";

import { openApkSource } from "./src/apk-source";
import { requireArgs } from "./src/args";
import { extractArt } from "./src/art/extract-art";
import { ExtractedData } from "./src/import/load";

const USAGE =
	"bun tools/extract/art.ts --apk <apk, apkm, xapk or folder of split apks> --data <folder written by run.ts> --astcenc <path to astcenc>";

const args = requireArgs(
	process.argv.slice(2),
	["apk", "data", "astcenc"],
	USAGE
);
const started = performance.now();
const data = new ExtractedData(resolve(args.data));
const source = await openApkSource(resolve(args.apk), join(data.dir, "_apks"));
try {
	const manifest = await extractArt(
		source,
		data,
		resolve(args.astcenc),
		(line) => process.stdout.write(`${line}\n`)
	);
	const seconds = ((performance.now() - started) / 1000).toFixed(1);
	process.stdout.write(
		[
			`game version ${manifest.gameVersion}`,
			`tools ${Object.entries(manifest.tools)
				.map(([name, version]) => `${name} ${version}`)
				.join(", ")}`,
			`${manifest.spritesWithoutPixels.length} sprites draw nothing: ${manifest.spritesWithoutPixels.join(", ")}`,
			...manifest.failures.map((f) => `could not draw ${f.item}: ${f.error}`),
			`done in ${seconds}s`,
			"",
		].join("\n")
	);
} finally {
	source.close();
}
