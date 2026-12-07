import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";

import {
	astcBlock,
	astcencVersion,
	astcFile,
	decodeAstc,
	readKtxRgba,
} from "../src/art/astc";
import { parseSc2 } from "../src/art/sc2";
import { parseSctx } from "../src/art/sctx";
import { SpriteSheet } from "../src/art/sheet";
import { decodeScTexture } from "../src/art/texture";
import { takeChildPeak } from "../src/child-usage";
import { buildKtx, buildSc2, buildSctx, QUAD_PIXELS } from "./art-fixtures";

/* Made-up files built in memory (test/art-fixtures.ts); no game files. */

describe("sctx", () => {
	test("reads the header, the level table and raw pixels", () => {
		const sctx = parseSctx(buildSctx(QUAD_PIXELS, 2, 2));
		expect(sctx).toMatchObject({ height: 2, pixelType: 70, width: 2 });
		expect(sctx.levels).toEqual([{ height: 2, offset: 0, width: 2 }]);
		expect([...sctx.data]).toEqual([...QUAD_PIXELS]);
	});

	test("inflates zstd data and skips the 16-byte padding", () => {
		const sctx = parseSctx(
			buildSctx(QUAD_PIXELS, 2, 2, { padded: true, zstd: true })
		);
		expect([...sctx.data]).toEqual([...QUAD_PIXELS]);
	});

	test("rejects other files and short data", () => {
		expect(() => parseSctx(new Uint8Array(32))).toThrow("not an SCTX");
		const short = buildSctx(QUAD_PIXELS, 2, 2);
		expect(() => parseSctx(short.subarray(0, short.length - 4))).toThrow(
			"header says 16"
		);
	});
});

describe("sc2", () => {
	for (const zstd of [false, true]) {
		test(`reads exports, shapes, clips, banks and textures (zstd ${zstd})`, () => {
			const sc = parseSc2(buildSc2({ zstd }));
			expect(sc.version).toBe(5);
			expect([...sc.exports]).toEqual([
				["icon_a", 2],
				["text_only", 3],
				["tinted", 4],
				["hidden", 5],
				["nested", 6],
			]);
			const square = sc.shapes.get(1)?.commands[0];
			expect(square?.texture).toBe(0);
			expect(square?.points[3]).toEqual({ u: 1, v: 1, x: 2, y: 2 });
			expect(sc.movieClips.get(6)).toEqual({
				bank: 0,
				childIds: [2],
				frames: [{ elements: [{ child: 0, matrix: 1 }], label: undefined }],
				id: 6,
			});
			expect(sc.banks[0]?.matrices[0]).toEqual({
				a: 2,
				b: 0,
				c: 0,
				d: 2,
				tx: 1,
				ty: 0,
			});
			expect(sc.banks[0]?.colors[0]).toEqual({
				add: [0, 0, 0],
				alpha: 128,
				mul: [255, 255, 255],
			});
			expect(sc.textures[0]).toMatchObject({
				external: "quad.sctx",
				height: 2,
				pixelType: 70,
				width: 2,
			});
		});
	}

	test("rejects other files and versions", () => {
		expect(() => parseSc2(new Uint8Array(16))).toThrow("not a Supercell");
		const v4 = buildSc2();
		v4.set([4, 0, 0, 0], 2);
		expect(() => parseSc2(v4)).toThrow("version 4");
	});
});

describe("textures", () => {
	test("raw .sctx textures decode to RGBA", () => {
		const sc = parseSc2(buildSc2());
		const image = decodeScTexture(
			sc.textures[0] as NonNullable<(typeof sc.textures)[0]>,
			() => buildSctx(QUAD_PIXELS, 2, 2),
			"unused"
		);
		expect(image).toEqual({ data: QUAD_PIXELS, height: 2, width: 2 });
	});

	test("luminance textures expand to grey", () => {
		const image = decodeScTexture(
			{
				data: new Uint8Array(),
				external: "l.sctx",
				format: 0,
				height: 1,
				pixelType: 265,
				width: 1,
			},
			() => buildSctx(new Uint8Array([90, 200]), 1, 1, { pixelType: 265 }),
			"unused"
		);
		expect([...image.data]).toEqual([90, 90, 90, 200]);
	});

	test("inline and unknown textures are refused", () => {
		const base = {
			data: new Uint8Array(),
			format: 0,
			height: 1,
			pixelType: 1,
			width: 1,
		};
		expect(() =>
			decodeScTexture(base, () => new Uint8Array(), "unused")
		).toThrow("not an .sctx file");
		expect(() =>
			decodeScTexture(
				{ ...base, external: "x.sctx" },
				() => buildSctx(new Uint8Array(4), 1, 1, { pixelType: 1 }),
				"unused"
			)
		).toThrow("pixel type 1 is not supported");
	});
});

describe("sprite sheet", () => {
	const files: Record<string, Uint8Array> = {
		"fixture.sc": buildSc2({ zstd: true }),
		"quad.sctx": buildSctx(QUAD_PIXELS, 2, 2),
	};
	const read = (name: string) => {
		const file = files[name];
		if (!file) {
			throw new Error(`no ${name}`);
		}
		return file;
	};
	const sheet = new SpriteSheet("fixture.sc", read, "unused");

	test("renders an export at the atlas' own density", () => {
		expect(sheet.has("icon_a")).toBe(true);
		expect(sheet.exportNames()).toContain("nested");
		expect(sheet.render("icon_a")).toEqual({
			data: QUAD_PIXELS,
			height: 2,
			width: 2,
		});
	});

	test("text-only and invisible exports draw nothing", () => {
		expect(sheet.render("text_only")).toBeUndefined();
		expect(sheet.render("hidden")).toBeUndefined();
		expect(() => sheet.render("missing")).toThrow("has no export missing");
	});
});

describe("astc", () => {
	test("block sizes follow the Supercell pixel types", () => {
		expect(astcBlock(204)).toEqual([4, 4]);
		expect(astcBlock(186 + 8)).toEqual([8, 8]);
		expect(astcBlock(204 + 5)).toBeUndefined();
		expect(astcBlock(70)).toBeUndefined();
	});

	test("the .astc header carries magic, block and size", () => {
		const file = astcFile(5, 300, [4, 4], new Uint8Array(2 * 75 * 16));
		expect([...file.subarray(0, 16)]).toEqual([
			0x13, 0xab, 0xa1, 0x5c, 4, 4, 1, 5, 0, 0, 44, 1, 0, 1, 0, 0,
		]);
		expect(file.length).toBe(16 + 2 * 75 * 16);
		expect(() => astcFile(8, 8, [4, 4], new Uint8Array(16))).toThrow(
			"needs 64"
		);
	});

	const rgb = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
	test("KTX reading expands grey and grey with alpha", () => {
		expect([...readKtxRgba(buildKtx(2, 1, 1, [7, 9])).data]).toEqual([
			7, 7, 7, 255, 9, 9, 9, 255,
		]);
		expect([
			...readKtxRgba(buildKtx(3, 1, 2, [7, 0, 9, 128, 5, 255], true)).data,
		]).toEqual([7, 7, 7, 0, 9, 9, 9, 128, 5, 5, 5, 255]);
	});

	test("KTX reading handles RGB and RGBA, packed and padded rows", () => {
		for (const padded of [false, true]) {
			expect([...readKtxRgba(buildKtx(2, 2, 3, rgb, padded)).data]).toEqual([
				1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255, 10, 11, 12, 255,
			]);
		}
		const rgba = [...QUAD_PIXELS];
		expect([...readKtxRgba(buildKtx(2, 2, 4, rgba)).data]).toEqual(rgba);
		expect(readKtxRgba(buildKtx(3, 1, 3, rgb.slice(0, 9), true))).toMatchObject(
			{
				height: 1,
				width: 3,
			}
		);
	});

	const astcenc =
		process.env.ASTCENC ??
		"D:/Code/.scratch/mocodb-tools/astcenc-5.7.1/win/bin/astcenc-sse4.1.exe";
	test.skipIf(!existsSync(astcenc))(
		"astcenc decodes a constant-colour block (set ASTCENC to run)",
		() => {
			/* Void-extent block: LDR, constant colour as four UNORM16 values. */
			const block = new Uint8Array([
				0xfc, 0xfd, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x00, 0x00,
				0x00, 0x80, 0xff, 0xff,
			]);
			const image = decodeAstc(astcenc, 4, 4, [4, 4], block);
			expect(image.width).toBe(4);
			const first = [...image.data.subarray(0, 4)];
			expect(first[0]).toBe(255);
			expect(first[1]).toBe(0);
			expect(Math.abs((first[2] as number) - 128)).toBeLessThanOrEqual(1);
			expect(first[3]).toBe(255);
			expect(new Set(image.data).size).toBeLessThanOrEqual(4);
			expect(astcencVersion(astcenc)).toContain("astcenc");
			/* The run reports its memory peak for the update job's step record. */
			expect(takeChildPeak()).toBeGreaterThan(0);
			expect(takeChildPeak()).toBe(0);
		}
	);
});
