/**
 * Runs the tear model tests (`*.tear.ts`) and replays every pinned failure in
 * tear.pins.json, so a fixed race stays fixed. The model tests need the
 * throwaway MongoDB of the other tests (packages/db/src/local.ts).
 *
 *   bun run test:tear              # 100 runs per model test
 *   TEAR_RUNS=500 bun run test:tear
 *
 * The property tests (`*.tear.test.ts`) run with `bun run test`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Glob, spawnSync } from "bun";

interface Pin {
	file: string;
	id: string;
	title?: string;
	token: string;
}

const runs = process.env.TEAR_RUNS ?? "100";
const root = join(import.meta.dir, "..");
/* Names this run's test databases, so they can all be dropped at the end. */
const dbRun = `${Date.now().toString(36)}${process.pid.toString(36)}`;
const env = { ...process.env, TEAR_DB_RUN: dbRun };

const tear = (args: string[], label: string): boolean => {
	console.log(`\n== ${label}`);
	const run = spawnSync(["bunx", "tear", "test", ...args], {
		cwd: root,
		env,
		stderr: "inherit",
		stdout: "inherit",
	});
	return run.exitCode === 0;
};

const files = [...new Glob("**/*.tear.ts").scanSync({ cwd: root })]
	.filter((file) => !file.includes("node_modules"))
	.sort();
const pins: Pin[] = JSON.parse(
	readFileSync(join(root, "tear.pins.json"), "utf8")
).pins;

const failed: string[] = [];
for (const file of files) {
	if (!tear([file, "--runs", runs], `${file}, ${runs} runs`)) {
		failed.push(file);
	}
}
for (const pin of pins) {
	if (
		!tear(
			[pin.file, "--replay", pin.token],
			`pin ${pin.id}: ${pin.title ?? ""}`
		)
	) {
		failed.push(`pin ${pin.id}`);
	}
}
const cleanup = spawnSync(
	["bun", "tools/extract/test/tear-cleanup.ts", dbRun],
	{ cwd: root, env, stderr: "inherit", stdout: "inherit" }
);
if (cleanup.exitCode !== 0) {
	failed.push("dropping the test databases");
}
if (failed.length > 0) {
	console.error(`\ntear: failed: ${failed.join(", ")}`);
	process.exit(1);
}
console.log(
	`\ntear: ${files.length} model test file(s) and ${pins.length} pin(s) passed`
);
