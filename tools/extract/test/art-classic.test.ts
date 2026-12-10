import { describe, expect, test } from "bun:test";
import { zstdCompressSync } from "node:zlib";

import { parseSc1, readTexFile, scVersion } from "../src/art/sc1";
import {
	decodeScTexture,
	ktxAstcBlock,
	readKtx,
	unblock,
} from "../src/art/texture";

/* Made-up classic .sc (version 1 to 4) and KTX files; no game files. */

const bytesOf = (parts: number[][]): Uint8Array => new Uint8Array(parts.flat());
const u16 = (value: number): number[] => [value & 0xff, (value >> 8) & 0xff];
const i32 = (value: number): number[] => {
	const out = new Uint8Array(4);
	new DataView(out.buffer).setInt32(0, value, true);
	return [...out];
};
const u32be = (value: number): number[] => {
	const out = new Uint8Array(4);
	new DataView(out.buffer).setUint32(0, value, false);
	return [...out];
};
const name = (text: string): number[] => [
	text.length,
	...new TextEncoder().encode(text),
];
const tag = (id: number, data: number[]): number[] => [
	id,
	...i32(data.length),
	...data,
];

/** "SC", version, an empty hash and the zstd body; version 4 adds a START block. */
function scFile(version: 1 | 4, body: number[]): Uint8Array {
	const head = version === 4 ? [...u32be(4), ...u32be(3)] : [...u32be(version)];
	const packed = [...zstdCompressSync(new Uint8Array(body))];
	const trailer =
		version === 4 ? [...new TextEncoder().encode("START"), 1, 2, 3] : [];
	return bytesOf([[0x53, 0x43], head, u32be(0), packed, trailer]);
}

/** Texture head: pixel type, u16 width, u16 height. */
const textureHead = (pixelType: number, width: number, height: number) => [
	pixelType,
	...u16(width),
	...u16(height),
];

const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const BLUE = [0, 0, 255, 255];
const WHITE = [255, 255, 255, 255];
const PIXELS = [...RED, ...GREEN, ...BLUE, ...WHITE];

/** A quad shape (command 4: texture 0, four points, then four uvs). */
const quad = tag(2, [
	...u16(1),
	...u16(1),
	...tag(4, [
		0,
		...[0, 0, 40, 0, 40, 40, 0, 40].flatMap(i32),
		...[0, 0, 2, 0, 2, 2, 0, 2].flatMap(u16),
	]),
	...tag(0, []),
]);

/** A clip with one child (the quad) placed with matrix 0, one frame "idle". */
const clip = tag(10, [
	...u16(2),
	24,
	...u16(1),
	...i32(1),
	...u16(0),
	...u16(0),
	...u16(0xff_ff),
	...u16(1),
	...u16(1),
	0xff,
	...tag(11, [...u16(1), ...name("idle")]),
	...tag(0, []),
]);

const matrix = tag(8, [...[2048, 0, 0, 1024, 200, -40].flatMap(i32)]);
const color = tag(9, [1, 2, 3, 128, 4, 5, 6]);

function scBody(texture: number[]): number[] {
	return [
		...[1, 1, 1, 0, 1, 1].flatMap(u16),
		0,
		0,
		0,
		0,
		0,
		...u16(1),
		...u16(2),
		...name("icon_test"),
		...texture,
		...matrix,
		...color,
		...quad,
		...clip,
		...tag(0, []),
	];
}

describe("classic .sc", () => {
	test("reads the version of classic and SC2 headers", () => {
		expect(scVersion(scFile(1, [0]))).toBe(1);
		expect(scVersion(scFile(4, [0]))).toBe(4);
		expect(scVersion(new Uint8Array([0x53, 0x43, 5, 0, 0, 0]))).toBe(5);
		expect(() => scVersion(new Uint8Array(8))).toThrow("not a Supercell");
	});

	test("reads exports, shapes, clips, banks and an inline texture", () => {
		const file = scFile(
			1,
			scBody(tag(1, [...textureHead(0, 2, 2), ...PIXELS]))
		);
		const sc = parseSc1(file, () => {
			throw new Error("no _tex.sc wanted");
		});
		expect(sc.version).toBe(1);
		expect(sc.exports.get("icon_test")).toBe(2);
		expect(sc.banks[0]?.matrices).toEqual([
			{ a: 2, b: 0, c: 0, d: 1, tx: 10, ty: -2 },
		]);
		expect(sc.banks[0]?.colors).toEqual([
			{ add: [1, 2, 3], alpha: 128, mul: [4, 5, 6] },
		]);
		const shape = sc.shapes.get(1);
		/* The four-point fan becomes two triangles. */
		expect(shape?.commands).toHaveLength(2);
		expect(shape?.commands[0]?.points).toEqual([
			{ u: 0, v: 0, x: 0, y: 0 },
			{ u: 1, v: 0, x: 2, y: 0 },
			{ u: 1, v: 1, x: 2, y: 2 },
		]);
		expect(sc.movieClips.get(2)).toEqual({
			bank: 0,
			childIds: [1],
			frames: [
				{
					elements: [{ child: 0, color: undefined, matrix: 0 }],
					label: "idle",
				},
			],
			id: 2,
		});
		const [texture] = sc.textures;
		expect(texture).toMatchObject({ height: 2, pixelType: 0, width: 2 });
		const image = decodeScTexture(
			texture as NonNullable<typeof texture>,
			() => new Uint8Array(),
			"astcenc"
		);
		expect([...image.data]).toEqual(PIXELS);
	});

	test("takes pixels from the _tex.sc file of a version 4 .sc", () => {
		const file = scFile(4, scBody(tag(1, textureHead(0, 2, 2))));
		/* RGBA4444, little-endian u16 per pixel: r g b a nibbles high to low. */
		const tex = scFile(4, [
			...tag(1, [
				...textureHead(2, 2, 2),
				...[0xf0_0f, 0x0f_0f, 0x00_ff, 0xff_ff].flatMap(u16),
			]),
			...tag(0, []),
		]);
		expect(readTexFile(tex)).toHaveLength(1);
		const sc = parseSc1(file, () => tex);
		const [texture] = sc.textures;
		expect(texture?.classic).toEqual({ blocks: false, ktx: false });
		const image = decodeScTexture(
			texture as NonNullable<typeof texture>,
			() => new Uint8Array(),
			"astcenc"
		);
		expect([...image.data]).toEqual(PIXELS);
	});

	test("rejects a _tex.sc with fewer textures than the .sc names", () => {
		const file = scFile(4, scBody(tag(1, textureHead(0, 2, 2))));
		const empty = scFile(4, tag(0, []));
		expect(() => parseSc1(file, () => empty)).toThrow("_tex.sc has 0");
	});

	test("reorders 32 x 32 block textures into rows", () => {
		/*
		 * 33 x 2: the first block stores x 0-31 of both rows (pixels 0-63), the
		 * second block x 32 of both rows (pixels 64 and 65).
		 */
		const width = 33;
		const data = new Uint8Array(width * 2 * 4);
		for (let i = 0; i < width * 2; i += 1) {
			data[i * 4] = i;
		}
		const rows = unblock({ data, height: 2, width });
		const red = (x: number, y: number) => rows.data[(y * width + x) * 4];
		expect(red(31, 0)).toBe(31);
		expect(red(32, 0)).toBe(64);
		expect(red(0, 1)).toBe(32);
		expect(red(32, 1)).toBe(65);
	});
});

describe("KTX 1", () => {
	function ktx(format: number, width: number, height: number): Uint8Array {
		const head = new Uint8Array(64);
		head.set([
			0xab, 0x4b, 0x54, 0x58, 0x20, 0x31, 0x31, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a,
		]);
		const view = new DataView(head.buffer);
		view.setUint32(12, 0x04_03_02_01, true);
		view.setUint32(28, format, true);
		view.setUint32(36, width, true);
		view.setUint32(40, height, true);
		view.setUint32(60, 4, true);
		const size = new Uint8Array(4);
		new DataView(size.buffer).setUint32(0, 16, true);
		return bytesOf([[...head], [9, 9, 9, 9], [...size], new Array(16).fill(7)]);
	}

	test("reads the size, the ASTC format and the first level", () => {
		const file = readKtx(ktx(0x93_b0, 4, 4));
		expect(file).toMatchObject({ format: 0x93_b0, height: 4, width: 4 });
		expect([...file.data]).toEqual(new Array(16).fill(7));
		expect(ktxAstcBlock(0x93_b0)).toEqual([4, 4]);
		expect(ktxAstcBlock(0x93_d7)).toEqual([8, 8]);
		expect(ktxAstcBlock(0x83_f0)).toBeUndefined();
	});

	test("rejects other files and short data", () => {
		expect(() => readKtx(new Uint8Array(80))).toThrow("not a KTX 1");
		const file = ktx(0x93_b0, 4, 4);
		expect(() => readKtx(file.subarray(0, file.length - 4))).toThrow(
			"passes the end"
		);
	});
});
