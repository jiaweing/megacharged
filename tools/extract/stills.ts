import { resolve } from "node:path";

import { optionalArg, requireArgs } from "./src/args";
import { STILLS_BROWSER_ENV } from "./src/stills/manifest";
import { runStillStep } from "./src/stills/still-step";

const USAGE = `bun tools/extract/stills.ts --data <folder written by run.ts, after models.ts> [--browser <headless chromium>, else $${STILLS_BROWSER_ENV}] [--cache <folder kept between runs>]`;

const argv = process.argv.slice(2);
const { data } = requireArgs(argv, ["data"], USAGE);
const browser = optionalArg(argv, "browser") ?? process.env[STILLS_BROWSER_ENV];
if (!browser) {
	throw new Error(
		`missing --browser or ${STILLS_BROWSER_ENV}\nusage: ${USAGE}`
	);
}
const cache = optionalArg(argv, "cache");
const started = performance.now();
const { drawn, manifest, reused } = await runStillStep(resolve(data), {
	browser: resolve(browser),
	cacheDir: cache ? resolve(cache) : undefined,
	log: (line) => process.stdout.write(`${line}\n`),
});
const seconds = ((performance.now() - started) / 1000).toFixed(1);
process.stdout.write(
	[
		`game version ${manifest.gameVersion}`,
		`${Object.keys(manifest.stills).length} stills (${drawn} drawn, ${reused} kept)`,
		...manifest.failures.map((f) => `could not draw ${f.item}: ${f.error}`),
		`done in ${seconds}s`,
		"",
	].join("\n")
);
