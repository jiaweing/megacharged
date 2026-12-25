import { describe, expect, test } from "bun:test";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

import { ART_DIR, ART_FILES_DIR } from "../src/art/art-files";
import { copyArtFiles } from "../src/import/art-store";
import { badNames } from "./art-game-fixtures";
import { artFile, messageOf, modelFile, tempDir } from "./helpers";

/*
 * copyArtFiles is the check that covers all three manifests of a data
 * folder: whatever art/manifest.json, art/models.json and art/stills.json
 * name, a file is copied only under a content hash plus .webp or .glb, and
 * the whole set is checked before the first copy.
 */

const PICTURE = artFile("a good picture");
const MODEL = modelFile("a good model");
const OTHER = artFile("another good picture");

/**
 * A data folder whose art/files holds the given files, and the path of a
 * served folder that does not exist yet (inside a temp folder of its own).
 */
function folders(files: string[]) {
	const dataDir = tempDir();
	const source = join(dataDir, ART_DIR, ART_FILES_DIR);
	mkdirSync(source, { recursive: true });
	for (const file of files) {
		writeFileSync(join(source, file), `bytes of ${file}`);
	}
	return { dataDir, source, target: join(tempDir(), "served") };
}

/** A set as the import builds it from manifests it only cast: any value. */
const names = (...values: unknown[]): Set<string> =>
	new Set(values) as Set<string>;

const refused = (name: string): string =>
	`art file name refused: ${JSON.stringify(name)}`;

describe("names the art copy refuses", () => {
	for (const good of [PICTURE, MODEL]) {
		for (const [what, bad] of badNames(good)) {
			test(`${what} (${JSON.stringify(bad)})`, () => {
				const { dataDir, target } = folders([PICTURE, MODEL, OTHER]);
				expect(() =>
					copyArtFiles(dataDir, target, names(PICTURE, bad, MODEL))
				).toThrow(refused(bad));
				expect(existsSync(target)).toBe(false);
			});
		}
	}

	test("a value that is not text, even one that reads as a good name", () => {
		const reads = { toString: () => PICTURE };
		for (const value of [[PICTURE], reads, 7, null, undefined, {}]) {
			const { dataDir, target } = folders([PICTURE]);
			expect(() => copyArtFiles(dataDir, target, names(value))).toThrow(
				"art file name refused: "
			);
			expect(existsSync(target)).toBe(false);
		}
	});

	test("a picture and a model under their content hash are copied", () => {
		const { dataDir, target } = folders([PICTURE, MODEL]);
		expect(copyArtFiles(dataDir, target, names(PICTURE, MODEL))).toEqual({
			copied: 2,
			present: 0,
		});
		expect(readdirSync(target).sort()).toEqual([PICTURE, MODEL].sort());
	});
});

describe("a copy that was cut", () => {
	test("is replaced by the whole file, and its leftovers are removed", () => {
		const { dataDir, target } = folders([PICTURE, MODEL]);
		mkdirSync(target);
		writeFileSync(join(target, PICTURE), "bytes");
		writeFileSync(join(target, `${MODEL}.copying`), "bytes");
		writeFileSync(join(target, "notes.copying"), "kept");
		expect(copyArtFiles(dataDir, target, names(PICTURE))).toEqual({
			copied: 1,
			present: 0,
		});
		expect(readFileSync(join(target, PICTURE), "utf8")).toBe(
			`bytes of ${PICTURE}`
		);
		expect(readdirSync(target).sort()).toEqual(
			[PICTURE, "notes.copying"].sort()
		);
	});

	test("a file the data folder no longer holds stays as it is", () => {
		const { dataDir, target } = folders([]);
		mkdirSync(target);
		writeFileSync(join(target, PICTURE), "whole");
		expect(copyArtFiles(dataDir, target, names(PICTURE))).toEqual({
			copied: 0,
			present: 1,
		});
	});
});

describe("a refused set of art files", () => {
	test("reads and writes nothing outside the two folders", () => {
		/* The file the bad name points at is there, so an unchecked copy would work. */
		const { dataDir, source, target } = folders([PICTURE]);
		const outside = artFile("outside the folder");
		writeFileSync(join(dirname(source), outside), "not art");
		expect(() =>
			copyArtFiles(dataDir, target, names(PICTURE, `../${outside}`))
		).toThrow(refused(`../${outside}`));
		expect(existsSync(join(dirname(target), outside))).toBe(false);
		expect(readdirSync(dirname(target))).toEqual([]);
	});

	test("copies none of its good files, the bad name last", () => {
		const { dataDir, target } = folders([PICTURE, MODEL, OTHER]);
		const set = names(PICTURE, MODEL, OTHER, "../x.webp");
		expect(() => copyArtFiles(dataDir, target, set)).toThrow(
			refused("../x.webp")
		);
		/* Not even the served folder is made. */
		expect(existsSync(target)).toBe(false);
	});

	test("leaves a served folder that holds files as it was", () => {
		const { dataDir, target } = folders([PICTURE, MODEL, OTHER]);
		expect(copyArtFiles(dataDir, target, names(PICTURE))).toEqual({
			copied: 1,
			present: 0,
		});
		writeFileSync(join(target, "notes.txt"), "kept");
		const before = readdirSync(target).sort();
		expect(() =>
			copyArtFiles(dataDir, target, names(MODEL, OTHER, `sub/${PICTURE}`))
		).toThrow(refused(`sub/${PICTURE}`));
		expect(readdirSync(target).sort()).toEqual(before);
		expect(readFileSync(join(target, PICTURE), "utf8")).toBe(
			`bytes of ${PICTURE}`
		);
	});

	test("names up to five refused names and counts the rest", () => {
		const { dataDir, target } = folders([]);
		const bad = Array.from({ length: 7 }, (_, index) => `../${index}.webp`);
		const message = messageOf(() =>
			copyArtFiles(dataDir, target, names(...bad))
		);
		for (const name of bad.slice(0, 5)) {
			expect(message).toContain(JSON.stringify(name));
		}
		expect(message).not.toContain(JSON.stringify(bad[5]));
		expect(message).toContain(" and 2 more ");
	});

	test("cuts a long refused name in the message", () => {
		const { dataDir, target } = folders([]);
		const long = "x".repeat(5000);
		const message = messageOf(() => copyArtFiles(dataDir, target, names(long)));
		expect(message).toContain(`"${"x".repeat(80)}..."`);
		expect(message.length).toBeLessThan(300);
	});
});
