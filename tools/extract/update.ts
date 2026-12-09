import { systemDeps } from "./src/update/context";
import { runUpdate } from "./src/update/runner";

/*
 * The automatic update job. Commands: check, fetch, extract, import,
 * forced-import, run (see "Automatic updates" in tools/extract/README.md).
 * Progress lines go to stdout; the last line is always one JSON summary and
 * the exit code says how the run ended.
 */

const summary = await runUpdate(
	process.argv.slice(2),
	process.env,
	systemDeps(process.env)
);
process.stdout.write(`${JSON.stringify(summary)}\n`);
process.exit(summary.exitCode);
