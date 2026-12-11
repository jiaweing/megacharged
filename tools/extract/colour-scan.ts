import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { requireArgs } from "./src/args";
import { ART_DIR, ART_FILES_DIR } from "./src/art/art-files";
import {
	checkColour,
	colourlessError,
	whitePartsNote,
} from "./src/models/colour-check";
import { modelIo } from "./src/models/convert";
import { MODEL_MANIFEST, type ModelManifest } from "./src/models/manifest";

/**
 * The colour scan: reads every model of `<data>/art/models.json` and fails
 * (exit 1) on any whose every part has no base colour texture, no base
 * colour factor and no COLOR_0, since it would draw pure white
 * (src/models/colour-check.ts; the models step already fails such a model
 * out, so this checks a data folder made before that, or by hand). Coloured
 * models with some white parts are listed as notes.
 */

const USAGE =
	"bun tools/extract/colour-scan.ts --data <folder after models.ts>";

const { data } = requireArgs(process.argv.slice(2), ["data"], USAGE);
const art = join(resolve(data), ART_DIR);
const manifest = JSON.parse(
	readFileSync(join(art, MODEL_MANIFEST), "utf8")
) as ModelManifest;
const io = await modelIo();
const white: string[] = [];
const notes: string[] = [];
const entries = Object.entries(manifest.models);
for (const [model, entry] of entries) {
	// biome-ignore lint/performance/noAwaitInLoops: one model at a time bounds memory
	const doc = await io.readBinary(
		new Uint8Array(readFileSync(join(art, ART_FILES_DIR, entry.file)))
	);
	const { allWhite, colourless } = checkColour(doc);
	if (allWhite) {
		white.push(`${model} (${entry.file}): ${colourlessError(colourless)}`);
	} else if (colourless.length > 0) {
		notes.push(`note ${model} (${entry.file}): ${whitePartsNote(colourless)}`);
	}
}
process.stdout.write(
	[
		`${entries.length} models scanned, ${white.length} would draw pure white, ${notes.length} have some white parts`,
		...white,
		...notes,
		"",
	].join("\n")
);
process.exitCode = white.length > 0 ? 1 : 0;
