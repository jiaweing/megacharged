import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { requireArgs } from "./src/args";
import { ART_DIR, ART_FILES_DIR } from "./src/art/art-files";
import { writeChaosIcons } from "./src/art/chaos-icons";
import { loadArtManifest } from "./src/import/art-links";
import { ExtractedData } from "./src/import/load";

/**
 * Draws the chaos monster icons into a data folder whose art was drawn
 * before art.ts drew them, from the art already there (no APK needed), and
 * adds them to art/manifest.json. art.ts does the same on a fresh run.
 */

const USAGE =
	"bun tools/extract/chaos-icons.ts --data <folder written by run.ts and art.ts>";

const args = requireArgs(process.argv.slice(2), ["data"], USAGE);
const data = new ExtractedData(resolve(args.data));
const manifest = loadArtManifest(data.dir);
if (!manifest) {
	process.stderr.write(
		`no art/manifest.json in ${data.dir}: run art.ts first\n`
	);
	process.exit(1);
}
const failures = manifest.failures.length;
const drawn = await writeChaosIcons(
	data,
	manifest,
	join(data.dir, ART_DIR, ART_FILES_DIR)
);
writeFileSync(
	join(data.dir, ART_DIR, "manifest.json"),
	JSON.stringify(manifest, null, 1)
);
process.stdout.write(
	[
		`${drawn} chaos monster icons drawn`,
		...manifest.failures
			.slice(failures)
			.map((f) => `could not draw ${f.item}: ${f.error}`),
		"",
	].join("\n")
);
