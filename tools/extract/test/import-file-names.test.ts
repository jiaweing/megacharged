import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { latestVersion } from "@mocodb/db/game-queries";
import {
	GameEntityModel,
	GameVersionModel,
	MapImageModel,
	UiArtModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { EntityKind } from "@mocodb/game-data/kinds";

import { ExtractedData } from "../src/import/load";
import { prepareImport, publishImport } from "../src/import/pipeline";
import { otherVersionStillFiles } from "../src/import/still-links";
import { type ImportStepOptions, importStep } from "../src/update/import-step";
import { StepRecorder } from "../src/update/measure";
import {
	AREA,
	craft,
	GAME_FILES,
	ICON_FILES,
	MAP_FILES,
	MAP_PICTURE,
	type ManifestName,
	MODEL_ENTRY,
	MODEL_FILE,
	MONSTER,
	SPRITE_FILES,
	STILL,
	STILL_ENTRY,
	STILL_ENTRY_FILES,
	WEAPON,
	writeArtGame,
} from "./art-game-fixtures";
import { artFile, modelFile, tempDir } from "./helpers";

/*
 * The whole import against a throwaway database, with a data folder whose
 * manifests were crafted: a bad file name from each of the three manifests
 * (art/manifest.json, art/models.json, art/stills.json) refuses the import
 * before anything is copied or stored. The tests run in order on one
 * database: the first import is the live version that every refused import
 * has to leave in place.
 */

let database: TestDatabase | undefined;
/* Made by the first import; its parent folder holds nothing else. */
const artDir = join(tempDir(), "served");
const FIRST = "1.0.0";
const NEXT = "1.1.0";
const LATER = "1.2.0";

const options = (): ImportStepOptions => ({
	accept: [],
	artDir,
	dryRun: false,
	force: false,
	hold: false,
	steps: new StepRecorder(),
});

const served = (): string[] => readdirSync(artDir).sort();

const stored = async (gameVersion: string) => ({
	records: await GameEntityModel.countDocuments({ gameVersion }),
	ui: await UiArtModel.countDocuments({ gameVersion }),
	versions: await GameVersionModel.countDocuments({ gameVersion }),
});
const NOTHING = { records: 0, ui: 0, versions: 0 };

const artOf = async (gameVersion: string, kind: EntityKind, key: string) =>
	(await GameEntityModel.findOne({ gameVersion, key, kind }).lean())?.art;

/** Runs the import of a crafted folder: it fails, copies nothing, stores nothing. */
async function expectRefused(dir: string, says: string): Promise<void> {
	const before = served();
	await expect(importStep(dir, options())).rejects.toThrow(says);
	expect(served()).toEqual(before);
	expect(readdirSync(dirname(artDir))).toEqual(["served"]);
	expect(await stored(NEXT)).toEqual(NOTHING);
	expect(await latestVersion()).toBe(FIRST);
}

/**
 * A name one folder above art/files, with a file at that place, so a copy
 * that did not check the name would read it and write it next to the served
 * folder.
 */
function escaping(dir: string, name: string): string {
	writeFileSync(join(dir, "art", name), "not art of this game");
	return `../${name}`;
}

beforeAll(async () => {
	database = await connectTestDatabase("import_file_names");
	await Promise.all(
		[GameEntityModel, GameVersionModel, MapImageModel, UiArtModel].map((m) =>
			m.init()
		)
	);
});

afterAll(async () => {
	await database?.close();
});

describe("art file names in the import", () => {
	test("art from all three manifests is linked, copied and stored", async () => {
		const result = await importStep(writeArtGame(FIRST), options());
		expect(result.result).toBe("imported");
		expect(served()).toEqual(GAME_FILES);
		expect(await artOf(FIRST, "weapon", WEAPON)).toMatchObject({
			icon: { files: ICON_FILES },
		});
		expect(await artOf(FIRST, "area", AREA)).toMatchObject({
			map: { files: { full: MAP_PICTURE } },
		});
		const grub = await artOf(FIRST, "monster", MONSTER);
		expect(grub?.model?.file).toBe(MODEL_FILE);
		expect(grub?.still).toStrictEqual(STILL);
	});

	const fromTheCopy: [
		what: string,
		manifest: ManifestName,
		path: string[],
		key: string,
		name: string,
	][] = [
		["a sprite file", "art", SPRITE_FILES, "256", artFile("escaped icon")],
		["a map file", "art", MAP_FILES, "full", artFile("escaped map")],
		["a model file", "models", MODEL_ENTRY, "file", modelFile("escaped model")],
	];
	for (const [what, manifest, path, key, name] of fromTheCopy) {
		test(`a bad name of ${what} is refused by the copy`, async () => {
			const dir = writeArtGame(NEXT);
			const bad = escaping(dir, name);
			craft(dir, manifest, path, key, bad);
			await expectRefused(dir, `art file name refused: ${JSON.stringify(bad)}`);
			expect(existsSync(join(dirname(artDir), name))).toBe(false);
		});
	}

	test("a refused import copies none of its good new files", async () => {
		/* The area's new map picture comes before the weapon's bad icon in the set. */
		const dir = writeArtGame(NEXT);
		const newMap = artFile("meadow map, drawn again");
		writeFileSync(join(dir, "art", "files", newMap), "a new map picture");
		craft(dir, "art", MAP_FILES, "full", newMap);
		craft(dir, "art", SPRITE_FILES, "256", "C:/x.webp");
		await expectRefused(dir, 'art file name refused: "C:/x.webp"');
		expect(served()).not.toContain(newMap);
	});

	test("a bad name of a still file is refused by the stills reader", async () => {
		const dir = writeArtGame(NEXT);
		const bad = escaping(dir, artFile("escaped still"));
		craft(dir, "stills", STILL_ENTRY_FILES, "2x", bad);
		await expectRefused(
			dir,
			`stills.json refused: the still of ${MODEL_FILE}: bad file name ${JSON.stringify(bad)} for size 2x`
		);
	});

	test("a __proto__ key in stills.json is refused", async () => {
		const dir = writeArtGame(NEXT);
		craft(dir, "stills", ["stills"], "__proto__", STILL);
		await expectRefused(
			dir,
			'stills.json refused: bad model file name "__proto__" in stills'
		);
	});

	test("a model file called __proto__ or constructor finds no still and is refused by the copy", async () => {
		for (const name of ["__proto__", "constructor"]) {
			const dir = writeArtGame(NEXT);
			craft(dir, "models", MODEL_ENTRY, "file", name);
			const prepared = prepareImport(new ExtractedData(dir));
			const grub = prepared.build.entities.find((e) => e.key === MONSTER);
			expect(grub?.art?.model?.file).toBe(name);
			expect(grub?.art).not.toHaveProperty("still");
			// biome-ignore lint/performance/noAwaitInLoops: one import at a time on one database
			await expectRefused(
				dir,
				`art file name refused: ${JSON.stringify(name)}`
			);
		}
	});

	test("the copy refuses a name that got past the readers", async () => {
		/* As if a later change let a name through: the set is still checked. */
		const dir = writeArtGame(NEXT);
		const prepared = prepareImport(new ExtractedData(dir));
		const bad = escaping(dir, artFile("escaped past the readers"));
		prepared.needed.add(bad);
		const before = served();
		await expect(publishImport(prepared, { artDir })).rejects.toThrow(
			`art file name refused: ${JSON.stringify(bad)}`
		);
		expect(served()).toEqual(before);
		expect(readdirSync(dirname(artDir))).toEqual(["served"]);
		expect(await stored(NEXT)).toEqual(NOTHING);
	});

	test("an extra field in a stills entry does not reach the record", async () => {
		const dir = writeArtGame(NEXT);
		craft(dir, "stills", STILL_ENTRY, "extra", { any: "thing" });
		craft(dir, "stills", STILL_ENTRY, "released", true);
		const result = await importStep(dir, options());
		expect(result.result).toBe("imported");
		const still = (await artOf(NEXT, "monster", MONSTER))?.still;
		expect(still).toStrictEqual(STILL);
		expect(Object.keys(still ?? {}).sort()).toEqual([
			"blur",
			"color",
			"files",
			"height",
			"width",
		]);
		expect(served()).toEqual(GAME_FILES);
	});

	test("a bad still name on a record of another version is refused when read back, before the import writes anything", async () => {
		expect([...(await otherVersionStillFiles(NEXT))].sort()).toEqual(
			Object.values(STILL.files).sort()
		);
		/* As a record written before the names were checked could hold it. */
		await GameEntityModel.updateOne(
			{ gameVersion: FIRST, key: MONSTER, kind: "monster" },
			{ $set: { "art.still.files.1x": "../x.webp" } }
		);
		const says = 'still file name refused: "../x.webp" (size 1x)';
		await expect(otherVersionStillFiles(NEXT)).rejects.toThrow(says);

		const dir = writeArtGame(LATER);
		const newMap = artFile("meadow map of a later version");
		writeFileSync(join(dir, "art", "files", newMap), "a new map picture");
		craft(dir, "art", MAP_FILES, "full", newMap);
		const before = served();
		await expect(importStep(dir, options())).rejects.toThrow(says);
		expect(served()).toEqual(before);
		expect(await stored(LATER)).toEqual(NOTHING);
		expect(await latestVersion()).toBe(NEXT);
	});
});
