import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

/*
 * The models step starts from other modules than the import does.
 * Each starting module must load by itself, in its own process: a circular
 * import that reads a constant too early only fails for some starting points.
 */

const ENTRIES = [
	"src/import/cosmetic-items.ts",
	"src/import/story-quests.ts",
	"src/import/build.ts",
	"src/models/wanted.ts",
	"src/models/extract-models.ts",
];

test.each(ENTRIES)("%s loads on its own", (entry) => {
	const path = join(import.meta.dir, "..", entry);
	const run = spawnSync(
		process.execPath,
		["-e", `await import(${JSON.stringify(path)})`],
		{ encoding: "utf8" }
	);
	expect(run.stderr).toBe("");
	expect(run.status).toBe(0);
});
