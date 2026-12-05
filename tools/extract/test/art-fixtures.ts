import { zstdCompressSync } from "node:zlib";

import {
	concat,
	type FbField,
	type FbSpec,
	le,
	sizePrefixedBuffer,
} from "./flatbuffer-builder";

/* Hand-made SCTX, SC2 and KTX files for the art tests (no game files). */

const u = (value: number, type: FbField["type"] = "u32"): FbField =>
	({ type, value }) as FbField;
const vec = (count: number, value: Uint8Array): FbField => ({
	count,
	type: "vector",
	value,
});
const tables = (value: FbSpec[]): FbField => ({ type: "tables", value });

/** 2x2 RGBA: red, green / blue, half transparent white. */
export const QUAD_PIXELS = new Uint8Array([
	255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 128,
]);

export const RAW_RGBA = 70;

/** An .sctx file with one level of raw pixels. */
export function buildSctx(
	pixels: Uint8Array,
	width: number,
	height: number,
	options: { padded?: boolean; pixelType?: number; zstd?: boolean } = {}
): Uint8Array {
	const header = sizePrefixedBuffer(
		[
			undefined,
			u(options.pixelType ?? RAW_RGBA),
			u(width),
			u(height),
			u(1),
			undefined,
			u(options.padded ? 8 : 0),
			u(pixels.length),
		],
		"SCTX"
	);
	const mip = sizePrefixedBuffer([u(width), u(height), u(0)]);
	const head = concat(header, le("u32", [mip.length]), mip);
	const padding = options.padded
		? new Uint8Array(Math.ceil(head.length / 16) * 16 - head.length)
		: new Uint8Array();
	const data = options.zstd ? new Uint8Array(zstdCompressSync(pixels)) : pixels;
	return concat(head, padding, data);
}

/** Half matrices: i16 a, b, c, d, tx, ty; scale /1024, move /20. */
const HALF_MATRICES = le(
	"i16",
	[
		[2048, 0, 0, 2048, 20, 0], // 0: scale 2, move x by 1
		[1024, 0, 0, 1024, 200, 0], // 1: move x by 10
	].flat()
);
/** Colours: mul r g b, alpha, add r g b. */
const COLORS = new Uint8Array([
	255,
	255,
	255,
	128,
	0,
	0,
	0, // 0: half alpha
	255,
	255,
	255,
	0,
	0,
	0,
	0, // 1: invisible
]);
const NONE = 0xff_ff;
/** u16 triples (child index, matrix, colour) of every clip's frame 0. */
const FRAME_ELEMENTS = [
	[0, 0, NONE], // clip 2 "icon_a": shape 1, scaled and moved
	[0, NONE, NONE], // clip 3 "text_only": a text field
	[0, NONE, 0], // clip 4 "tinted": shape 1 at half alpha
	[0, NONE, 1], // clip 5 "hidden": shape 1, invisible
	[0, 1, NONE], // clip 6 "nested": clip 2 moved by 10
];
const STRINGS = ["", "icon_a", "text_only", "tinted", "hidden", "nested"];
/** Vertices: f32 x, f32 y, u16 u, u16 v. A 2x2 square as a strip. */
const POINTS = concat(
	...[
		[0, 0, 0, 0],
		[2, 0, NONE, 0],
		[0, 2, 0, NONE],
		[2, 2, NONE, NONE],
	].map(([x, y, tu, tv]) =>
		concat(
			le("f32", [x as number, y as number]),
			le("u16", [tu as number, tv as number])
		)
	)
);

const clip = (id: number, child: number, element: number): FbSpec => {
	const spec: FbSpec = [];
	spec[0] = u(id);
	spec[5] = vec(1, le("u16", [child]));
	spec[8] = vec(1, le("u32", [1, 0]));
	spec[9] = u(element * 3);
	spec[10] = u(0);
	return spec;
};

/**
 * A version 5 .sc file: shape 1 (a textured square on texture 0, which is
 * the external "quad.sctx") and the clips listed in FRAME_ELEMENTS.
 */
export function buildSc2(options: { zstd?: boolean } = {}): Uint8Array {
	const storageSpec: FbSpec = [];
	storageSpec[0] = { type: "strings", value: STRINGS };
	storageSpec[4] = vec(
		FRAME_ELEMENTS.length * 3,
		le("u16", FRAME_ELEMENTS.flat())
	);
	storageSpec[5] = vec(POINTS.length, POINTS);
	storageSpec[6] = tables([[undefined, vec(2, COLORS), vec(2, HALF_MATRICES)]]);
	const storage = sizePrefixedBuffer(storageSpec);
	const texture: FbSpec = [
		u(0),
		u(RAW_RGBA),
		u(2),
		u(2),
		undefined,
		{ type: "string", value: "quad.sctx" },
	];
	const chunks = [
		[vec(5, le("u16", [2, 3, 4, 5, 6])), vec(5, le("u32", [1, 2, 3, 4, 5]))],
		[],
		[tables([[u(1), vec(1, le("u32", [0, 0, 4, 0]))]])],
		[
			tables([
				clip(2, 1, 0),
				clip(3, 99, 1),
				clip(4, 1, 2),
				clip(5, 1, 3),
				clip(6, 2, 4),
			]),
		],
		[],
		[tables([[{ type: "table", value: texture }]])],
	].map((spec) => sizePrefixedBuffer(spec as FbSpec));
	const body = concat(storage, ...chunks);
	const stored = options.zstd ? new Uint8Array(zstdCompressSync(body)) : body;
	const headerSpec: FbSpec = [u(2), u(3)];
	headerSpec[8] = u(storage.length);
	headerSpec[11] = u(stored.length);
	return concat(
		new Uint8Array([0x53, 0x43]),
		le("u32", [5]),
		sizePrefixedBuffer(headerSpec),
		stored
	);
}

/** An uncompressed KTX 1 file as astcenc writes it (`padRows` adds 4-byte row padding). */
export function buildKtx(
	width: number,
	height: number,
	channels: 1 | 2 | 3 | 4,
	pixels: number[],
	padRows = false
): Uint8Array {
	/* GL_RED, GL_RG, GL_RGB, GL_RGBA, as astcenc picks them. */
	const format = [0x19_03, 0x82_27, 0x19_07, 0x19_08][channels - 1] as number;
	const packed = width * channels;
	const stride = padRows ? Math.ceil(packed / 4) * 4 : packed;
	const data = new Uint8Array(stride * height);
	for (let y = 0; y < height; y += 1) {
		data.set(pixels.slice(y * packed, (y + 1) * packed), y * stride);
	}
	const header = le("u32", [
		0,
		0,
		0,
		0x04_03_02_01,
		0x14_01,
		1,
		format,
		format,
		format,
		width,
		height,
		0,
		0,
		1,
		1,
		0,
	]);
	return concat(header, le("u32", [data.length]), data);
}
