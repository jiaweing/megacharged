import { describe, expect, test } from "bun:test";
import {
	existsSync,
	mkdirSync,
	readFileSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";

import { STILL_PIXELS } from "@mocodb/game-data/still-render";
import sharp from "sharp";

import { ART_FILE_NAME } from "../src/art/art-files";
import type { DraftEntity } from "../src/import/entity-factory";
import { linkStills, releasedStillFiles } from "../src/import/still-links";
import type { ModelManifest } from "../src/models/manifest";
import { dominantColor, encodeStill } from "../src/stills/encode-still";
import { STILL_MANIFEST, type StillManifest } from "../src/stills/manifest";
import { renderStills } from "../src/stills/render-stills";
import type { StillRenderer } from "../src/stills/still-page";
import { tempDir } from "./helpers";

/*
 * The still step: one still per model file, drawn only when the file (its
 * content hash) has no still of the current rule yet, with files named by
 * the content hash of their bytes so the same drawing always gets the same
 * names. The browser is replaced by a renderer that paints a square in a
 * colour taken from the glb bytes, so the tests need no Chromium.
 */

const VERSION = "14.4.0";

/** A fake glb: the bytes only feed the stub renderer's colour. */
const glb = (seed: number): Uint8Array =>
	new Uint8Array([seed, (seed * 7) % 256, (seed * 13) % 256, 1, 2, 3]);

const modelEntry = (file: string) => ({
	animated: true,
	bytes: 6,
	file,
	from: [],
	graphTextures: 0,
	size: [1, 1, 1] as [number, number, number],
	textures: 0,
	triangles: 1,
});

/** A data folder with art/models.json and its glb files. */
function dataFolder(models: Record<string, [string, number]>): string {
	const dir = tempDir();
	const files = join(dir, "art", "files");
	mkdirSync(files, { recursive: true });
	const manifest: ModelManifest = {
		characters: {},
		createdAt: "2026-12-07T00:00:00.000Z",
		failures: [],
		gameVersion: VERSION,
		models: {},
		tools: {},
		unresolved: [],
	};
	for (const [name, [file, seed]] of Object.entries(models)) {
		manifest.models[name] = modelEntry(file);
		writeFileSync(join(files, file), glb(seed));
	}
	writeFileSync(join(dir, "art", "models.json"), JSON.stringify(manifest));
	return dir;
}

/** Counts openings and drawings; paints the glb's first bytes as a colour. */
function stubRenderer() {
	const counts = { drawn: 0, opened: 0 };
	const open = (): Promise<StillRenderer> => {
		counts.opened += 1;
		return Promise.resolve({
			close: () => Promise.resolve(),
			render: async (bytes: Uint8Array) => {
				counts.drawn += 1;
				const side = STILL_PIXELS["2x"];
				const png = await sharp({
					create: {
						background: { alpha: 0, b: 0, g: 0, r: 0 },
						channels: 4,
						height: side,
						width: side,
					},
				})
					.composite([
						{
							input: {
								create: {
									background: {
										alpha: 1,
										b: bytes[2] ?? 0,
										g: bytes[1] ?? 0,
										r: bytes[0] ?? 0,
									},
									channels: 4,
									height: side / 2,
									width: side / 2,
								},
							},
							left: side / 4,
							top: side / 4,
						},
					])
					.png()
					.toBuffer();
				return new Uint8Array(png);
			},
			tool: "stub",
		});
	};
	return { counts, open };
}

const run = (
	dataDir: string,
	open: () => Promise<StillRenderer>,
	cacheDir?: string
) =>
	renderStills({ cacheDir, dataDir, log: () => undefined, openRenderer: open });

const readManifest = (dataDir: string): StillManifest =>
	JSON.parse(
		readFileSync(join(dataDir, "art", STILL_MANIFEST), "utf8")
	) as StillManifest;

const FILE_A = `${"a".repeat(20)}.glb`;
const FILE_B = `${"b".repeat(20)}.glb`;
const FILE_C = `${"c".repeat(20)}.glb`;

describe("the still step", () => {
	test("draws one still per model file and writes stills.json", async () => {
		// Two prefabs share one file, as tutorial and normal variants can.
		const dir = dataFolder({
			grub: [FILE_A, 10],
			grub_tutorial: [FILE_A, 10],
			warden: [FILE_B, 200],
		});
		const stub = stubRenderer();
		const result = await run(dir, stub.open);
		expect(result).toMatchObject({ drawn: 2, reused: 0 });
		expect(stub.counts).toEqual({ drawn: 2, opened: 1 });
		const manifest = readManifest(dir);
		expect(Object.keys(manifest.stills).sort()).toEqual([FILE_A, FILE_B]);
		expect(manifest).toMatchObject({
			failures: [],
			gameVersion: VERSION,
			tools: { browser: "stub" },
		});
		const still = manifest.stills[FILE_A];
		expect(still).toMatchObject({ height: 256, width: 256 });
		for (const name of Object.values(still?.files ?? {})) {
			expect(name).toMatch(ART_FILE_NAME);
			expect(existsSync(join(dir, "art", "files", name))).toBe(true);
		}
		expect(still?.color).toBe("#0a4682");
		expect(still?.blur).toStartWith("data:image/webp;base64,");
	});

	test("a second run draws nothing and never opens the browser", async () => {
		const dir = dataFolder({ grub: [FILE_A, 10], warden: [FILE_B, 200] });
		await run(dir, stubRenderer().open);
		const first = readManifest(dir).stills;
		const again = stubRenderer();
		const result = await run(dir, again.open);
		expect(result).toMatchObject({ drawn: 0, reused: 2 });
		expect(again.counts).toEqual({ drawn: 0, opened: 0 });
		expect(readManifest(dir).stills).toEqual(first);
	});

	test("only a model whose file changed is drawn again", async () => {
		const dir = dataFolder({ grub: [FILE_A, 10], warden: [FILE_B, 200] });
		await run(dir, stubRenderer().open);
		const before = readManifest(dir).stills;
		// The warden's model changed: models.json names a new content hash.
		const models = JSON.parse(
			readFileSync(join(dir, "art", "models.json"), "utf8")
		) as ModelManifest;
		models.models.warden = modelEntry(FILE_C);
		writeFileSync(join(dir, "art", "files", FILE_C), glb(99));
		writeFileSync(join(dir, "art", "models.json"), JSON.stringify(models));
		const stub = stubRenderer();
		const result = await run(dir, stub.open);
		expect(result).toMatchObject({ drawn: 1, reused: 1 });
		const after = readManifest(dir).stills;
		expect(after[FILE_A]).toEqual(before[FILE_A] as never);
		expect(after[FILE_C]?.files).not.toEqual(before[FILE_B]?.files as never);
		expect(after[FILE_B]).toBeUndefined();
	});

	test("a still of another rule or with a missing file is drawn again", async () => {
		const dir = dataFolder({ grub: [FILE_A, 10], warden: [FILE_B, 200] });
		await run(dir, stubRenderer().open);
		const manifest = readManifest(dir);
		writeFileSync(
			join(dir, "art", STILL_MANIFEST),
			JSON.stringify({ ...manifest, rule: "0" })
		);
		const stub = stubRenderer();
		expect(await run(dir, stub.open)).toMatchObject({ drawn: 2 });
		const lost = readManifest(dir).stills[FILE_B]?.files["1x"] as string;
		unlinkSync(join(dir, "art", "files", lost));
		expect(await run(dir, stubRenderer().open)).toMatchObject({
			drawn: 1,
			reused: 1,
		});
	});

	test("the cache folder carries stills to the next game version", async () => {
		const cache = tempDir();
		const first = dataFolder({ grub: [FILE_A, 10], warden: [FILE_B, 200] });
		await run(first, stubRenderer().open, cache);
		// A new version's data folder: same grub model, a new warden model.
		const next = dataFolder({ grub: [FILE_A, 10], warden: [FILE_C, 99] });
		const stub = stubRenderer();
		const result = await run(next, stub.open, cache);
		expect(result).toMatchObject({ drawn: 1, reused: 1 });
		const kept = readManifest(next).stills[FILE_A];
		expect(kept).toEqual(readManifest(first).stills[FILE_A] as never);
		for (const name of Object.values(kept?.files ?? {})) {
			expect(existsSync(join(next, "art", "files", name))).toBe(true);
		}
		const cached = JSON.parse(
			readFileSync(join(cache, STILL_MANIFEST), "utf8")
		) as StillManifest;
		expect(Object.keys(cached.stills).sort()).toEqual([FILE_A, FILE_B, FILE_C]);
	});

	test("a browser that does not start fails the step", async () => {
		const dir = dataFolder({ grub: [FILE_A, 10] });
		const broken = () => Promise.reject(new Error("no chromium here"));
		await expect(run(dir, broken)).rejects.toThrow("no chromium here");
	});

	test("without models.json the step says to run the models step first", async () => {
		const dir = tempDir();
		await expect(run(dir, stubRenderer().open)).rejects.toThrow(
			"run the models step before the still step"
		);
	});
});

describe("still files", () => {
	test("the same drawing gets the same names in any folder", async () => {
		const png = await sharp({
			create: {
				background: { alpha: 1, b: 40, g: 120, r: 220 },
				channels: 4,
				height: 512,
				width: 512,
			},
		})
			.png()
			.toBuffer();
		const one = await encodeStill(tempDir(), png);
		const two = await encodeStill(tempDir(), png);
		expect(two).toEqual(one);
		expect(one.files["1x"]).not.toBe(one.files["2x"]);
	});

	test("the main colour is the heaviest colour group, background ignored", () => {
		const pixels = [
			[255, 0, 0, 255],
			[250, 2, 4, 255],
			[0, 0, 255, 255],
			[0, 255, 0, 10],
			[0, 255, 0, 10],
			[0, 255, 0, 10],
		];
		const image = {
			data: new Uint8Array(pixels.flat()),
			height: 1,
			width: pixels.length,
		};
		expect(dominantColor(image)).toBe("#fd0102");
		expect(
			dominantColor({ data: new Uint8Array(4), height: 1, width: 1 })
		).toBe("#000000");
	});
});

describe("linking stills in the import", () => {
	const still = {
		blur: "data:image/webp;base64,AA==",
		color: "#123456",
		files: { "1x": `${"1".repeat(20)}.webp`, "2x": `${"2".repeat(20)}.webp` },
		height: 256,
		width: 256,
	};
	const entity = (key: string, file: string | undefined, released = true) =>
		({
			art: file ? { model: { animated: true, bytes: 1, file } } : undefined,
			key,
			released,
		}) as unknown as DraftEntity;

	test("a record gets the still of its model; others are left alone", () => {
		const grub = entity("grub", FILE_A);
		const hidden = entity("hidden", FILE_A, false);
		const plain = entity("plain", FILE_B);
		const noArt = entity("blade", undefined);
		const manifest = {
			stills: { [FILE_A]: still },
		} as unknown as StillManifest;
		expect(linkStills([grub, hidden, plain, noArt], manifest)).toBe(2);
		expect(grub.art?.still).toEqual(still);
		expect(grub.art?.model?.file).toBe(FILE_A);
		expect(plain.art?.still).toBeUndefined();
		expect(noArt.art).toBeUndefined();
		// Only released records' files are copied to the served folder.
		expect([...releasedStillFiles([grub, hidden, plain])].sort()).toEqual([
			still.files["1x"],
			still.files["2x"],
		]);
	});
});
