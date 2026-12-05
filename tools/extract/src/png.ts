import { deflateSync, inflateSync } from "node:zlib";

const SIGNATURE = new Uint8Array([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const COLOR_TYPE_RGBA = 6;
const BIT_DEPTH = 8;
const CHANNELS = 4;

const CRC_TABLE = (() => {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n += 1) {
		let c = n;
		for (let k = 0; k < 8; k += 1) {
			c = c & 1 ? 0xed_b8_83_20 ^ (c >>> 1) : c >>> 1;
		}
		table[n] = c >>> 0;
	}
	return table;
})();

export function crc32(bytes: Uint8Array): number {
	let crc = 0xff_ff_ff_ff;
	for (const byte of bytes) {
		crc = (CRC_TABLE[(crc ^ byte) & 0xff] as number) ^ (crc >>> 8);
	}
	return (crc ^ 0xff_ff_ff_ff) >>> 0;
}

const chunk = (type: string, data: Uint8Array): Uint8Array => {
	const out = new Uint8Array(12 + data.length);
	const view = new DataView(out.buffer);
	view.setUint32(0, data.length);
	out.set(new TextEncoder().encode(type), 4);
	out.set(data, 8);
	view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
	return out;
};

/** Encodes RGBA pixels (row major, 4 bytes per pixel) as a PNG file. */
export function encodePng(
	width: number,
	height: number,
	rgba: Uint8Array
): Uint8Array {
	if (rgba.length !== width * height * CHANNELS) {
		throw new Error("pixel buffer size does not match the image size");
	}
	const header = new Uint8Array(13);
	const view = new DataView(header.buffer);
	view.setUint32(0, width);
	view.setUint32(4, height);
	header[8] = BIT_DEPTH;
	header[9] = COLOR_TYPE_RGBA;
	const stride = width * CHANNELS;
	const raw = new Uint8Array((stride + 1) * height);
	for (let y = 0; y < height; y += 1) {
		raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
	}
	const parts = [
		SIGNATURE,
		chunk("IHDR", header),
		chunk("IDAT", new Uint8Array(deflateSync(raw, { level: 9 }))),
		chunk("IEND", new Uint8Array()),
	];
	return concat(parts);
}

const concat = (parts: Uint8Array[]): Uint8Array => {
	const total = parts.reduce((sum, part) => sum + part.length, 0);
	const out = new Uint8Array(total);
	let offset = 0;
	for (const part of parts) {
		out.set(part, offset);
		offset += part.length;
	}
	return out;
};

export interface DecodedPng {
	height: number;
	/** Row major, 4 bytes per pixel. */
	rgba: Uint8Array;
	width: number;
}

const paeth = (left: number, up: number, upLeft: number): number => {
	const p = left + up - upLeft;
	const pa = Math.abs(p - left);
	const pb = Math.abs(p - up);
	const pc = Math.abs(p - upLeft);
	if (pa <= pb && pa <= pc) {
		return left;
	}
	return pb <= pc ? up : upLeft;
};

const FILTER_NONE = 0;
const FILTER_SUB = 1;
const FILTER_UP = 2;
const FILTER_AVERAGE = 3;
const FILTER_PAETH = 4;

const predict = (
	filter: number,
	left: number,
	up: number,
	upLeft: number
): number => {
	switch (filter) {
		case FILTER_SUB:
			return left;
		case FILTER_UP:
			return up;
		case FILTER_AVERAGE:
			return (left + up) >> 1;
		case FILTER_PAETH:
			return paeth(left, up, upLeft);
		default:
			throw new Error(`unknown PNG filter type ${filter}`);
	}
};

/** Undoes the PNG row filter of one scanline in place (filter types 0 to 4). */
function unfilterRow(
	filter: number,
	row: Uint8Array,
	previous: Uint8Array
): void {
	if (filter === FILTER_NONE) {
		return;
	}
	for (let i = 0; i < row.length; i += 1) {
		const left = i >= CHANNELS ? (row[i - CHANNELS] as number) : 0;
		const upLeft = i >= CHANNELS ? (previous[i - CHANNELS] as number) : 0;
		const up = previous[i] as number;
		row[i] = ((row[i] as number) + predict(filter, left, up, upLeft)) & 0xff;
	}
}

/**
 * Decodes an 8-bit RGBA, non-interlaced PNG, the format `encodePng` writes
 * (the map layout images of run.ts). Other formats are refused.
 */
export function decodePng(png: Uint8Array): DecodedPng {
	const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
	if (!SIGNATURE.every((byte, i) => png[i] === byte)) {
		throw new Error("not a PNG file");
	}
	let width = 0;
	let height = 0;
	const data: Uint8Array[] = [];
	for (let at = SIGNATURE.length; at + 8 <= png.length; ) {
		const length = view.getUint32(at);
		const type = new TextDecoder().decode(png.subarray(at + 4, at + 8));
		const body = png.subarray(at + 8, at + 8 + length);
		if (type === "IHDR") {
			width = view.getUint32(at + 8);
			height = view.getUint32(at + 12);
			const rgba8 = body[8] === BIT_DEPTH && body[9] === COLOR_TYPE_RGBA;
			if (!rgba8 || body[12] !== 0) {
				throw new Error("only 8-bit RGBA, non-interlaced PNG is supported");
			}
		} else if (type === "IDAT") {
			data.push(body);
		}
		at += 12 + length;
	}
	const raw = new Uint8Array(inflateSync(concat(data)));
	const stride = width * CHANNELS;
	if (raw.length !== (stride + 1) * height) {
		throw new Error("PNG pixel data does not match the image size");
	}
	const rgba = new Uint8Array(stride * height);
	let previous = new Uint8Array(stride);
	for (let y = 0; y < height; y += 1) {
		const start = y * (stride + 1);
		const row = raw.slice(start + 1, start + 1 + stride);
		unfilterRow(raw[start] as number, row, previous);
		rgba.set(row, y * stride);
		previous = row;
	}
	return { height, rgba, width };
}
