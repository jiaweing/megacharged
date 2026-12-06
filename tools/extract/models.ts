import { join, resolve } from "node:path";

import { openApkSource } from "./src/apk-source";
import { optionalArg, requireArgs } from "./src/args";
import { ExtractedData } from "./src/import/load";
import { extractModels } from "./src/models/extract-models";

const USAGE =
	"bun tools/extract/models.ts --apk <apk, apkm, xapk or folder of split apks> --data <folder written by run.ts> --astcenc <path to astcenc> --decoder <Supercell-Flat-Converter checkout> --python <python with its requirements> [--only <character,character>]";

const argv = process.argv.slice(2);
const args = requireArgs(
	argv,
	["apk", "data", "astcenc", "decoder", "python"],
	USAGE
);
const only = optionalArg(argv, "only");
const started = performance.now();
const data = new ExtractedData(resolve(args.data));
const source = await openApkSource(resolve(args.apk), join(data.dir, "_apks"));
try {
	const manifest = await extractModels(
		source,
		data,
		resolve(args.astcenc),
		{ dir: resolve(args.decoder), python: resolve(args.python) },
		(line) => process.stdout.write(`${line}\n`),
		only ? new Set(only.split(",")) : undefined
	);
	const sizes = Object.values(manifest.models).map((model) => model.bytes);
	const total = sizes.reduce((sum, bytes) => sum + bytes, 0);
	const seconds = ((performance.now() - started) / 1000).toFixed(1);
	process.stdout.write(
		[
			`game version ${manifest.gameVersion}`,
			`${sizes.length} models, ${(total / 1e6).toFixed(1)} MB, largest ${(Math.max(0, ...sizes) / 1e3).toFixed(0)} kB`,
			`${Object.values(manifest.models).filter((m) => m.animated).length} with an idle clip`,
			`no rig found for ${manifest.unresolved.length} characters: ${manifest.unresolved.join(", ")}`,
			...manifest.failures.map(
				(f) => `could not convert ${f.item}: ${f.error}`
			),
			`done in ${seconds}s`,
			"",
		].join("\n")
	);
} finally {
	source.close();
}
