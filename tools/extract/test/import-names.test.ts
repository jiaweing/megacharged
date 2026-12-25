import { describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { ExtractManifest } from "../src/extract";
import { isPathPart, isVersion, manifestProblem } from "../src/import/names";
import { type ImportStepOptions, importStep } from "../src/update/import-step";
import { StepRecorder } from "../src/update/measure";
import { resultOf } from "../src/update/outcome";
import { entry, writeExtract } from "./import-fixtures";
import { writeGame } from "./update-fixtures";

/* The versions and names of extracted data, checked before the import uses them. */

const manifest = (over: Record<string, unknown> = {}): ExtractManifest =>
	({
		contentVersion: "14.4.0.1",
		gameVersion: "14.4.0",
		tables: ["csv_logic/gear", "cosmetics"],
		worlds: ["earth", "World 2 (test)"],
		...over,
	}) as unknown as ExtractManifest;

const options = (over: Partial<ImportStepOptions> = {}): ImportStepOptions => ({
	accept: [],
	dryRun: false,
	force: true,
	hold: false,
	steps: new StepRecorder(),
	...over,
});

const BAD_PARTS = [
	"",
	".",
	"..",
	".hidden",
	"../gear",
	"a/b",
	"a\\b",
	"C:x",
	"a\0b",
	"a\nb",
	7,
	null,
	undefined,
];

describe("a version", () => {
	test("is two to five numbers with dots", () => {
		for (const good of ["14.4", "14.4.0", "14.4.0.1", "1.2.3.4.5"]) {
			expect(isVersion(good)).toBe(true);
		}
		for (const bad of [
			"",
			"14",
			"14.x.0",
			"14.4.0-beta",
			"1e9.0",
			"14..4",
			" 14.4.0",
			"14.4.0\n",
			"9999999.0",
			14.4,
			undefined,
		]) {
			expect(isVersion(bad)).toBe(false);
		}
	});
});

describe("the names of a manifest", () => {
	test("a plain name is one path part", () => {
		for (const good of ["gear", "World 2 (test)", "a..b", "Straße"]) {
			expect(isPathPart(good)).toBe(true);
		}
		for (const bad of BAD_PARTS) {
			expect(isPathPart(bad)).toBe(false);
		}
	});

	test("the extraction's own names are fine, and lists may be missing", () => {
		expect(manifestProblem(manifest())).toBeUndefined();
		expect(
			manifestProblem(manifest({ tables: undefined, worlds: undefined }))
		).toBeUndefined();
	});

	test("the first bad version or name is told", () => {
		expect(manifestProblem(manifest({ gameVersion: "latest" }))).toBe(
			'gameVersion "latest" is not a version'
		);
		expect(manifestProblem(manifest({ contentVersion: 5 }))).toBe(
			"contentVersion 5 is not a version"
		);
		expect(
			manifestProblem(manifest({ tables: ["csv_logic/../../x"] }))
		).toContain("in tables");
		expect(manifestProblem(manifest({ worlds: ["earth", "../x"] }))).toBe(
			'the name "../x" in worlds is not a file name'
		);
	});
});

describe("a map name from a table cell", () => {
	test("is never read outside the maps folder", () => {
		const data = writeExtract({
			english: {},
			maps: { meadow: {} },
			tables: { battle_scenes: [entry("Meadow", {})] },
		});
		expect(data.map("Meadow")?.name).toBe("meadow");
		expect(data.map("../manifest")).toBeUndefined();
		writeFileSync(join(data.dir, "secret.png"), "not a map");
		expect(data.mapImage("../secret")).toBeUndefined();
	});
});

describe("the import step", () => {
	const refusal = async (
		dataDir: string,
		over?: Partial<ImportStepOptions>
	) => {
		try {
			await importStep(dataDir, options(over));
		} catch (error) {
			expect(resultOf(error)).toBe("refused");
			return (error as Error).message;
		}
		throw new Error("not refused");
	};

	/* Refused before the database is asked: this file has no connection. */
	test("refuses a version that is not one, also with --force", async () => {
		const dir = writeGame("1.0.0", ["Sword"]);
		const path = join(dir, "manifest.json");
		const data = JSON.parse(readFileSync(path, "utf8"));
		writeFileSync(path, JSON.stringify({ ...data, gameVersion: "1.x.0" }));
		expect(await refusal(dir)).toContain('gameVersion "1.x.0"');
	});

	test("refuses another version than the only one taken", async () => {
		const dir = writeGame("1.0.0", ["Sword"]);
		expect(await refusal(dir, { onlyVersion: "1.1.0" })).toContain(
			"the data holds 1.0.0, but only 1.1.0"
		);
	});
});
