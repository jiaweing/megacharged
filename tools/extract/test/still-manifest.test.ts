import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { DraftEntity } from "../src/import/entity-factory";
import { addStillFiles, linkStills } from "../src/import/still-links";
import {
	loadStillManifest,
	readStillManifest,
	STILL_MANIFEST,
	STILL_RULE,
	type StillManifest,
	stillFor,
} from "../src/stills/manifest";
import { renderStills } from "../src/stills/render-stills";
import {
	badNames,
	craft,
	craftFile,
	craftText,
	MODEL_FILE,
	ownKey,
	STILL,
	STILL_ENTRY,
	STILL_ENTRY_FILES,
	STILL_FILES,
	writeArtGame,
} from "./art-game-fixtures";
import { artFile, messageOf, tempDir } from "./helpers";
import { dataFolder, FILE_A, FILE_B, stubRenderer } from "./still-fixtures";

/*
 * art/stills.json is not trusted: a data folder can be a hand-over. One
 * strict reader (readStillManifest) refuses a manifest with a bad key, name,
 * size, number or field as a whole and builds every still new; a still is
 * looked up by the manifest's own keys only (stillFor); and the names of a
 * record's still are checked again where they are collected (addStillFiles).
 */

const refusedManifest = (dir: string): string =>
	`${join(dir, "art", STILL_MANIFEST)} refused: `;

/** The reader's error for a data folder, or an empty text when it reads. */
const refusal = (dir: string): string =>
	messageOf(() => loadStillManifest(dir));

const NOT_TEXT = [[STILL_FILES["1x"]], 7, null, {}, true];

describe("the stills manifest reader", () => {
	test("reads what the still step writes", () => {
		const manifest = loadStillManifest(writeArtGame("3.2.1"));
		expect(manifest).toStrictEqual({
			createdAt: "2026-12-08T00:00:00.000Z",
			failures: [],
			gameVersion: "3.2.1",
			rule: STILL_RULE,
			stills: { [MODEL_FILE]: STILL },
			tools: { browser: "fixture" },
		});
		expect(readStillManifest(tempDir())).toBeUndefined();
	});

	for (const [what, bad] of badNames(STILL_FILES["1x"])) {
		test(`refuses a still file name: ${what} (${JSON.stringify(bad)})`, () => {
			const dir = writeArtGame();
			craft(dir, "stills", STILL_ENTRY_FILES, "1x", bad);
			expect(refusal(dir)).toBe(
				`${refusedManifest(dir)}the still of ${MODEL_FILE}: bad file name ${JSON.stringify(bad)} for size 1x`
			);
		});
	}

	test("refuses a still file name that is not text", () => {
		for (const value of NOT_TEXT) {
			const dir = writeArtGame();
			craft(dir, "stills", STILL_ENTRY_FILES, "2x", value);
			expect(refusal(dir)).toContain(
				`the still of ${MODEL_FILE}: bad file name `
			);
		}
	});

	const badKeys = [
		...badNames(MODEL_FILE),
		["a key every object has", "__proto__"],
		["another key every object has", "constructor"],
		["a picture name", artFile("not a model")],
	];
	for (const [what, bad] of badKeys) {
		test(`refuses a model key: ${what} (${JSON.stringify(bad)})`, () => {
			const dir = writeArtGame();
			craft(dir, "stills", ["stills"], bad as string, STILL);
			expect(refusal(dir)).toBe(
				`${refusedManifest(dir)}bad model file name ${JSON.stringify(bad)} in stills`
			);
		});
	}

	test("refuses a size the still step does not write", () => {
		for (const size of ["3x", "full", "__proto__", "1X"]) {
			const dir = writeArtGame();
			craft(dir, "stills", STILL_ENTRY_FILES, size, STILL_FILES["1x"]);
			expect(refusal(dir)).toBe(
				`${refusedManifest(dir)}the still of ${MODEL_FILE}: unknown size ${JSON.stringify(size)}`
			);
		}
	});

	test("refuses a number that is not finite or not a number", () => {
		/* 1e999 is valid JSON and parses to Infinity. */
		const endless = writeArtGame();
		craftText(endless, "stills", (text) =>
			text.replace('"height":256', '"height":1e999')
		);
		expect(refusal(endless)).toContain("height is not a finite number");
		for (const field of ["height", "width"]) {
			for (const value of ["256", null, [256], {}]) {
				const dir = writeArtGame();
				craft(dir, "stills", STILL_ENTRY, field, value);
				expect(refusal(dir)).toBe(
					`${refusedManifest(dir)}the still of ${MODEL_FILE}: ${field} is not a finite number`
				);
			}
		}
	});

	test("refuses a blur that is not a small WebP data URL", () => {
		const blurs = [
			"javascript:alert(1)",
			"https://example.com/blur.webp",
			"data:image/svg+xml;base64,AAAA",
			'data:image/webp;base64,AAAA");background:url(https://example.com/x',
			`data:image/webp;base64,${"A".repeat(5000)}`,
			"",
			7,
			null,
		];
		for (const blur of blurs) {
			const dir = writeArtGame();
			craft(dir, "stills", STILL_ENTRY, "blur", blur);
			expect(refusal(dir)).toContain(`the still of ${MODEL_FILE}: blur `);
		}
	});

	test("refuses a colour that is not #rrggbb", () => {
		const colors = ["red", "#12345", "#8FB379", "#8fb379;top:0", "", 7, null];
		for (const color of colors) {
			const dir = writeArtGame();
			craft(dir, "stills", STILL_ENTRY, "color", color);
			expect(refusal(dir)).toContain(`the still of ${MODEL_FILE}: `);
			expect(refusal(dir)).toContain("color");
		}
	});

	test("refuses a manifest of another shape and names the part", () => {
		const cases: [path: string[], key: string, value: unknown, says: string][] =
			[
				[[], "stills", [STILL], "stills is not an object"],
				[[], "stills", null, "stills is not an object"],
				[["stills"], MODEL_FILE, "x", `the still of ${MODEL_FILE} is not`],
				[["stills"], MODEL_FILE, [STILL], `the still of ${MODEL_FILE} is not`],
				[
					STILL_ENTRY,
					"files",
					[],
					`the still of ${MODEL_FILE}: files is not an object`,
				],
				[[], "failures", {}, "failures is not a list"],
				[[], "failures", [{ error: 1, item: "x" }], "failures[0].error"],
				[[], "tools", { browser: 7 }, 'tools: "browser" is not text'],
				[[], "rule", 2, "rule is not text"],
				[[], "gameVersion", null, "gameVersion is not text"],
				[[], "createdAt", {}, "createdAt is not text"],
			];
		for (const [path, key, value, says] of cases) {
			const dir = writeArtGame();
			craft(dir, "stills", path, key, value);
			expect(refusal(dir)).toContain(`${refusedManifest(dir)}${says}`);
		}
		for (const text of ["[]", "null", '"stills"', "{", ""]) {
			const dir = writeArtGame();
			writeFileSync(join(dir, "art", STILL_MANIFEST), text);
			expect(refusal(dir)).toContain(refusedManifest(dir));
		}
	});

	test("builds every still new: a field the still step does not write is left out", () => {
		const dir = writeArtGame();
		craft(dir, "stills", STILL_ENTRY, "extra", { any: "thing" });
		craft(dir, "stills", STILL_ENTRY, "$set", { released: true });
		craft(dir, "stills", [], "extra", "top level");
		craft(dir, "stills", [], "failures", [{ error: "e", extra: 1, item: "i" }]);
		const manifest = loadStillManifest(dir);
		expect(manifest?.stills[MODEL_FILE]).toStrictEqual(STILL);
		expect(Object.keys(manifest ?? {}).sort()).toEqual([
			"createdAt",
			"failures",
			"gameVersion",
			"rule",
			"stills",
			"tools",
		]);
		expect(manifest?.failures).toStrictEqual([{ error: "e", item: "i" }]);
	});
});

const manifestOf = (stills: object): StillManifest =>
	({ rule: STILL_RULE, stills }) as StillManifest;

const withModel = (file: unknown): DraftEntity =>
	({
		art: { model: { animated: true, bytes: 1, file } },
		key: String(file),
		released: true,
	}) as unknown as DraftEntity;

describe("looking a still up", () => {
	test("finds the still of a model file", () => {
		const manifest = manifestOf({ [MODEL_FILE]: STILL });
		expect(stillFor(manifest, MODEL_FILE)).toBe(STILL);
		expect(stillFor(manifest, FILE_A)).toBeUndefined();
		expect(stillFor(undefined, MODEL_FILE)).toBeUndefined();
	});

	test("looks at the manifest's own keys only", () => {
		const inherited = manifestOf(Object.create({ [MODEL_FILE]: STILL }));
		expect(stillFor(inherited, MODEL_FILE)).toBeUndefined();
	});

	test("looks only for a model file name", () => {
		/* A manifest that did not come through the reader, with these as own keys. */
		const stills = {};
		const keys = ["__proto__", "constructor", "toString", "../x.glb", ""];
		for (const key of keys) {
			ownKey(stills, key, STILL);
		}
		const manifest = manifestOf(stills);
		for (const key of keys) {
			expect(stillFor(manifest, key)).toBeUndefined();
		}
		for (const value of [[MODEL_FILE], 7, null, undefined, {}]) {
			expect(stillFor(manifestOf({ [MODEL_FILE]: STILL }), value)).toBe(
				undefined
			);
		}
	});

	test("a model called __proto__ or constructor gets no still", () => {
		/* The model name comes from art/models.json, which is only a cast. */
		const manifest = loadStillManifest(writeArtGame());
		const names = ["__proto__", "constructor", "toString", "hasOwnProperty"];
		const entities = names.map(withModel);
		expect(linkStills(entities, manifest)).toBe(0);
		for (const entity of entities) {
			expect(entity.art).not.toHaveProperty("still");
		}
		const grub = withModel(MODEL_FILE);
		expect(linkStills([grub], manifest)).toBe(1);
		expect(grub.art?.still).toStrictEqual(STILL);
	});
});

describe("the still files of a record", () => {
	const collect = (files: unknown): string[] => {
		const set = new Set<string>();
		addStillFiles(set, { still: { ...STILL, files } } as never);
		return [...set].sort();
	};

	test("are added by size", () => {
		expect(collect(STILL_FILES)).toEqual(Object.values(STILL_FILES).sort());
		expect(collect({ "1x": STILL_FILES["1x"] })).toEqual([STILL_FILES["1x"]]);
		expect(collect({ "1x": null })).toEqual([]);
		const none = new Set<string>();
		addStillFiles(none, undefined);
		addStillFiles(none, null);
		addStillFiles(none, {});
		expect(none.size).toBe(0);
	});

	for (const [what, bad] of badNames(STILL_FILES["2x"])) {
		test(`refuses ${what} (${JSON.stringify(bad)})`, () => {
			/* As a record of another version read back from the database holds it. */
			expect(() => collect({ "1x": STILL_FILES["1x"], "2x": bad })).toThrow(
				`still file name refused: ${JSON.stringify(bad)} (size 2x)`
			);
		});
	}

	test("refuses a name that is not text", () => {
		for (const value of [[STILL_FILES["1x"]], 7, {}, true]) {
			expect(() => collect({ "1x": value })).toThrow(
				"still file name refused: "
			);
		}
	});

	test("takes a size from the record's own keys only", () => {
		expect(collect(Object.create({ "1x": "../x.webp" }))).toEqual([]);
	});
});

describe("the still step and a crafted folder", () => {
	const run = (dataDir: string, cacheDir?: string) => {
		const stub = stubRenderer();
		const result = renderStills({
			cacheDir,
			dataDir,
			log: () => undefined,
			openRenderer: stub.open,
		});
		return { result, stub };
	};
	const stillsOf = (dir: string): string => join(dir, "art", STILL_MANIFEST);

	test("a model file name in models.json that is not one fails the step", async () => {
		const dir = dataFolder({ grub: [FILE_A, 10], warden: [FILE_B, 200] });
		/* The file the bad name points at is there, so an unchecked step would draw it. */
		const bad = `../${FILE_B}`;
		writeFileSync(join(dir, "art", FILE_B), "not a model of the art folder");
		craftFile(
			join(dir, "art", "models.json"),
			["models", "warden"],
			"file",
			bad
		);
		const { result, stub } = run(dir);
		await expect(result).rejects.toThrow(
			`art/models.json names a model file that is not one: ${JSON.stringify(bad)}`
		);
		expect(stub.counts).toEqual({ drawn: 0, opened: 0 });
		expect(existsSync(stillsOf(dir))).toBe(false);
	});

	test("a models.json without a game version or without models fails the step and leaves the cache usable", async () => {
		const cache = tempDir();
		await run(dataFolder({ grub: [FILE_A, 10] }), cache).result;
		const cached = readFileSync(join(cache, STILL_MANIFEST), "utf8");
		const cases: [key: string, value: unknown, says: string][] = [
			["gameVersion", 7, "art/models.json has no game version"],
			["gameVersion", null, "art/models.json has no game version"],
			["models", null, "art/models.json has no models"],
			["models", "grub", "art/models.json has no models"],
			[
				"models",
				{ grub: null },
				"art/models.json names a model file that is not one: undefined",
			],
		];
		for (const [key, value, says] of cases) {
			const dir = dataFolder({ grub: [FILE_A, 10], warden: [FILE_B, 200] });
			craftFile(join(dir, "art", "models.json"), [], key, value);
			const { result, stub } = run(dir, cache);
			// biome-ignore lint/performance/noAwaitInLoops: one run at a time on one cache folder
			await expect(result).rejects.toThrow(says);
			expect(stub.counts).toEqual({ drawn: 0, opened: 0 });
			expect(existsSync(stillsOf(dir))).toBe(false);
			expect(readFileSync(join(cache, STILL_MANIFEST), "utf8")).toBe(cached);
		}
		/* The cache still reads: the next good folder takes the grub's still from it. */
		const next = run(dataFolder({ grub: [FILE_A, 10] }), cache);
		expect(await next.result).toMatchObject({ drawn: 0, reused: 1 });
	});

	test("a crafted stills.json in the data folder fails the step", async () => {
		const dir = dataFolder({ grub: [FILE_A, 10] });
		await run(dir).result;
		craftFile(stillsOf(dir), ["stills", FILE_A, "files"], "1x", "../x.webp");
		const { result, stub } = run(dir);
		await expect(result).rejects.toThrow('bad file name "../x.webp"');
		expect(stub.counts).toEqual({ drawn: 0, opened: 0 });
	});

	test("a crafted stills.json in the cache folder fails the step and copies nothing", async () => {
		const cache = tempDir();
		await run(dataFolder({ grub: [FILE_A, 10] }), cache).result;
		/* The next version's folder would take the grub's still from the cache. */
		const outside = artFile("outside the cache files");
		writeFileSync(join(cache, outside), "not a still");
		craftFile(
			join(cache, STILL_MANIFEST),
			["stills", FILE_A, "files"],
			"1x",
			`../${outside}`
		);
		const next = dataFolder({ grub: [FILE_A, 10] });
		const before = readdirSync(join(next, "art", "files")).sort();
		const { result, stub } = run(next, cache);
		await expect(result).rejects.toThrow(
			`${join(cache, STILL_MANIFEST)} refused: the still of ${FILE_A}: bad file name ${JSON.stringify(`../${outside}`)} for size 1x`
		);
		expect(stub.counts).toEqual({ drawn: 0, opened: 0 });
		expect(readdirSync(join(next, "art", "files")).sort()).toEqual(before);
		expect(existsSync(join(next, "art", outside))).toBe(false);
		expect(existsSync(stillsOf(next))).toBe(false);
	});
});
