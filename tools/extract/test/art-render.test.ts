import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";

import sharp from "sharp";

import {
	thumbnail,
	writeSingle,
	writeSquareVariants,
	writeWideVariants,
} from "../src/art/encode";
import {
	cropImage,
	emptyImage,
	opaqueBounds,
	padToSquare,
	type RgbaImage,
} from "../src/art/image";
import {
	MAP_PIXELS_PER_TILE,
	paletteFrom,
	renderMapBase,
} from "../src/art/map-base";
import {
	collectTriangles,
	multiply,
	nativeScale,
	rasterize,
} from "../src/art/render";
import { parseSc2 } from "../src/art/sc2";
import type { MapBin } from "../src/map-bin";
import { buildSc2, QUAD_PIXELS } from "./art-fixtures";
import { tempDir } from "./helpers";

/* Made-up sprites, images and maps; no game files. */

const ART_FILE = /^[0-9a-f]{20}\.webp$/;

const QUAD: RgbaImage = { data: QUAD_PIXELS, height: 2, width: 2 };

const filled = (
	width: number,
	height: number,
	rgba: [number, number, number, number]
): RgbaImage => {
	const image = emptyImage(width, height);
	for (let i = 0; i < width * height; i += 1) {
		image.data.set(rgba, i * 4);
	}
	return image;
};

describe("render", () => {
	const sc = parseSc2(buildSc2());
	const id = (name: string) => sc.exports.get(name) as number;

	test("matrices compose parent first", () => {
		const scale = { a: 2, b: 0, c: 0, d: 2, tx: 1, ty: 0 };
		const move = { a: 1, b: 0, c: 0, d: 1, tx: 10, ty: 5 };
		expect(multiply(move, scale)).toEqual({
			a: 2,
			b: 0,
			c: 0,
			d: 2,
			tx: 11,
			ty: 5,
		});
	});

	test("triangle strips follow nested clip matrices", () => {
		const triangles = collectTriangles(sc, id("nested"));
		expect(triangles).toHaveLength(2);
		const xs = triangles.flatMap((t) => t.points.map((p) => p.x));
		expect(Math.min(...xs)).toBe(11);
		expect(Math.max(...xs)).toBe(15);
		expect(triangles[0]?.color.alpha).toBe(255);
	});

	test("colour transforms pass down, invisible children and text are skipped", () => {
		expect(collectTriangles(sc, id("tinted"))[0]?.color.alpha).toBe(128);
		expect(collectTriangles(sc, id("hidden"))).toEqual([]);
		expect(collectTriangles(sc, id("text_only"))).toEqual([]);
	});

	test("native scale keeps one output pixel per atlas texel", () => {
		const triangles = collectTriangles(sc, id("icon_a"));
		expect(nativeScale(triangles, [QUAD])).toBeCloseTo(0.5);
		expect(nativeScale(triangles, [])).toBe(1);
	});

	test("rasterizing applies the colour transform", () => {
		const image = rasterize(collectTriangles(sc, id("tinted")), [QUAD], 1);
		expect(image.width).toBe(2);
		expect([...image.data.subarray(0, 4)]).toEqual([255, 0, 0, 128]);
		expect(rasterize([], [QUAD], 1).width).toBe(0);
	});
});

describe("image helpers", () => {
	const image = emptyImage(5, 4);
	image.data.set([9, 9, 9, 255], (1 * 5 + 2) * 4);
	image.data.set([9, 9, 9, 4], (3 * 5 + 4) * 4);

	test("opaque bounds honour the alpha threshold", () => {
		expect(opaqueBounds(image)).toEqual({
			height: 3,
			left: 2,
			top: 1,
			width: 3,
		});
		expect(opaqueBounds(image, 8)).toEqual({
			height: 1,
			left: 2,
			top: 1,
			width: 1,
		});
		expect(opaqueBounds(emptyImage(3, 3))).toBeUndefined();
	});

	test("crop and pad keep the pixels in place", () => {
		const cropped = cropImage(image, { height: 1, left: 2, top: 1, width: 1 });
		expect([...cropped.data]).toEqual([9, 9, 9, 255]);
		const square = padToSquare(filled(3, 1, [1, 2, 3, 255]));
		expect(square.width).toBe(3);
		expect(square.height).toBe(3);
		expect(square.data[3]).toBe(0);
		expect(square.data[(1 * 3 + 0) * 4 + 3]).toBe(255);
	});
});

describe("map base", () => {
	const BLOCKED = 1 << 6;
	const PASSAGE = 1 << 5;
	/** 3x3 tiles: a walkable middle row with a passage on the right. */
	const map: MapBin = {
		headerFlags: 0,
		height: 3,
		markerLayers: [],
		prefabs: [],
		scripts: [],
		tileHi: new Uint32Array([
			BLOCKED,
			BLOCKED,
			BLOCKED,
			0,
			0,
			PASSAGE,
			BLOCKED,
			BLOCKED,
			BLOCKED,
		]),
		tileLo: new Uint32Array(9),
		width: 3,
		zoneNames: [],
	};

	test("the palette comes from the art, or a default green", () => {
		expect(paletteFrom(undefined).ground).toBe("#8fb379");
		const red = paletteFrom(filled(6, 6, [200, 40, 30, 255]));
		const [r, g, b] = [1, 3, 5].map((at) =>
			Number.parseInt(red.ground.slice(at, at + 2), 16)
		) as [number, number, number];
		expect(r).toBeGreaterThan(g);
		expect(r).toBeGreaterThan(b);
		expect(red.edge).not.toBe(red.ground);
	});

	test("one tile is MAP_PIXELS_PER_TILE pixels; blocked tiles stay clear", () => {
		const palette = paletteFrom(undefined);
		const image = renderMapBase(map, palette);
		const P = MAP_PIXELS_PER_TILE;
		expect(image.width).toBe(3 * P);
		expect(image.height).toBe(3 * P);
		const alphaAt = (x: number, y: number) =>
			image.data[(y * image.width + x) * 4 + 3];
		expect(alphaAt(P / 2, P + P / 2)).toBe(255);
		expect(alphaAt(P / 2, 2 * P + P - 1)).toBe(0);
		/* The passage tile is drawn, in a different colour from the ground. */
		const at = ((P + P / 2) * image.width + 2 * P + P / 2) * 4;
		expect(image.data[at + 3]).toBe(255);
		const groundAt = ((P + P / 2) * image.width + P / 2) * 4;
		expect(image.data[at + 2]).not.toBe(image.data[groundAt + 2]);
	});

	/*
	 * A made-up 30 by 10 map: main ground at x 5 to 29 (250 tiles) and a loose
	 * strip at x 0, y 2 to 6 (5 tiles, 2%) with nothing on it.
	 */
	const strip = (prefabs: MapBin["prefabs"]): MapBin => {
		const width = 30;
		const height = 10;
		const tileHi = new Uint32Array(width * height);
		for (let y = 0; y < height; y += 1) {
			for (let x = 0; x < width; x += 1) {
				const ground = x >= 5 || (x === 0 && y >= 2 && y <= 6);
				tileHi[y * width + x] = ground ? 0 : BLOCKED;
			}
		}
		return {
			...map,
			height,
			prefabs,
			tileHi,
			tileLo: new Uint32Array(width * height),
			width,
		};
	};
	const alphaOf = (image: RgbaImage, tx: number, ty: number) => {
		const P = MAP_PIXELS_PER_TILE;
		return image.data[
			((ty * P + P / 2) * image.width + tx * P + P / 2) * 4 + 3
		];
	};

	test("loose ground the game puts nothing on is not drawn", () => {
		const image = renderMapBase(strip([]), paletteFrom(undefined));
		expect(alphaOf(image, 0, 4)).toBe(0);
		expect(alphaOf(image, 15, 4)).toBe(255);
	});

	test("a piece with a prefab on it stays", () => {
		const prefab = {
			code: 1,
			name: "made_up",
			rotation: 0,
			scale: 1,
			x: 0.5,
			y: 4.5,
		};
		const image = renderMapBase(strip([prefab]), paletteFrom(undefined));
		expect(alphaOf(image, 0, 4)).toBe(255);
	});

	test("the shadow still reaches the tile under the ground; far tiles stay clear", () => {
		/* A made-up 9 by 9 map with one block of ground at x 2 to 6, y 2 to 4. */
		const size = 9;
		const tileHi = new Uint32Array(size * size).fill(BLOCKED);
		for (let y = 2; y <= 4; y += 1) {
			tileHi.fill(0, y * size + 2, y * size + 7);
		}
		const image = renderMapBase(
			{
				...map,
				height: size,
				tileHi,
				tileLo: new Uint32Array(size * size),
				width: size,
			},
			paletteFrom(undefined)
		);
		expect(alphaOf(image, 4, 3)).toBe(255);
		/* Shadow only: the tile under the ground is part drawn, never solid. */
		const shadow = alphaOf(image, 4, 5) as number;
		expect(shadow).toBeGreaterThan(0);
		expect(shadow).toBeLessThan(255);
		const P = MAP_PIXELS_PER_TILE;
		const tileAlpha = (tx: number, ty: number) => {
			let sum = 0;
			for (let y = ty * P; y < (ty + 1) * P; y += 1) {
				for (let x = tx * P; x < (tx + 1) * P; x += 1) {
					sum += image.data[(y * image.width + x) * 4 + 3] as number;
				}
			}
			return sum;
		};
		expect(tileAlpha(4, 7)).toBe(0);
		expect(tileAlpha(0, 3)).toBe(0);
		expect(tileAlpha(8, 3)).toBe(0);
	});
});

describe("encode", () => {
	const decode = async (dir: string, file: string) => {
		const { data, info } = await sharp(join(dir, file))
			.ensureAlpha()
			.raw()
			.toBuffer({ resolveWithObject: true });
		return { data, height: info.height, width: info.width };
	};

	test("icons are trimmed, square, transparent and content-named", async () => {
		const dir = tempDir();
		const image = emptyImage(40, 30);
		const solid = filled(20, 10, [200, 50, 50, 255]);
		for (let y = 0; y < 10; y += 1) {
			image.data.set(
				solid.data.subarray(y * 80, (y + 1) * 80),
				((y + 5) * 40 + 10) * 4
			);
		}
		const variants = await writeSquareVariants(dir, image, [96, 256]);
		expect(variants).toMatchObject({ height: 20, width: 20 });
		expect(Object.keys(variants?.files ?? {})).toEqual(["96", "256"]);
		expect(variants?.files["96"]).toMatch(ART_FILE);
		const icon = await decode(dir, variants?.files["96"] as string);
		expect([icon.width, icon.height]).toEqual([96, 96]);
		expect(icon.data[3]).toBe(0);
		expect(icon.data[(48 * 96 + 48) * 4 + 3]).toBe(255);
		/* Same picture, same names: nothing is written twice. */
		const again = await writeSquareVariants(dir, image, [96, 256]);
		expect(again?.files).toEqual(variants?.files as Record<string, string>);
		expect(readdirSync(dir)).toHaveLength(2);
		expect(await writeSquareVariants(dir, emptyImage(4, 4), [96])).toBe(
			undefined
		);
	});

	test("wide art is never upscaled and keeps a full copy", async () => {
		const dir = tempDir();
		const variants = await writeWideVariants(
			dir,
			filled(300, 100, [10, 120, 200, 255]),
			[200, 640]
		);
		expect(Object.keys(variants.files).sort()).toEqual(["200", "640", "full"]);
		expect((await decode(dir, variants.files["200"] as string)).width).toBe(
			200
		);
		expect((await decode(dir, variants.files["640"] as string)).width).toBe(
			300
		);
		const single = await writeSingle(dir, QUAD);
		expect(single).toMatchObject({ height: 2, width: 2 });
		expect((await thumbnail(filled(300, 100, [1, 2, 3, 255]), 30)).height).toBe(
			10
		);
	});
});
