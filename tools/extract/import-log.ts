import { LOCAL_DATABASE_URL } from "@mocodb/db/local";

import { optionalArg } from "./src/args";
import { describeRun } from "./src/import/run-log";
import { KEPT_IMPORT_RUNS, lastImportRuns } from "./src/import/run-log-store";
import { connectDatabase, disconnectDatabase } from "./src/update/database";

/*
 * Prints the last data imports, newest first: what each added, changed, hid
 * and removed. Reads only.
 */

const USAGE = `bun tools/extract/import-log.ts [--last <1 to ${KEPT_IMPORT_RUNS}, default 5>] [--json]`;

const argv = process.argv.slice(2);
const last = Number(argv.includes("--last") ? optionalArg(argv, "last") : 5);
if (!(Number.isInteger(last) && last >= 1 && last <= KEPT_IMPORT_RUNS)) {
	throw new Error(`--last needs a number\nusage: ${USAGE}`);
}

await connectDatabase(process.env.DATABASE_URL ?? LOCAL_DATABASE_URL);
try {
	const runs = await lastImportRuns(last);
	const lines = runs.map((run) =>
		argv.includes("--json") ? JSON.stringify(run) : describeRun(run)
	);
	process.stdout.write(
		`${lines.length > 0 ? lines.join("\n") : "no import is logged yet"}\n`
	);
} finally {
	await disconnectDatabase();
}
