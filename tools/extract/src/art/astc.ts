import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { spawnSync as spawnMeasured } from "bun";

import { noteChildPeak } from "../child-usage";
import type { RgbaImage } from "./image";

/**
 * ASTC blocks are decoded by ARM's reference decoder, astcenc (Apache 2.0,
 * github.com/ARM-software/astc-encoder), run as a separate program on a
 * temporary .astc file. It writes an uncompressed KTX 1 file, which is read
 * back here.
 */

/** Block size per Supercell pixel type (ScPixel.hpp of SupercellTexture). */
const BLOCKS: Record<number, [number, number]> = {};
const SIZES: [number, number][] = [
	[4, 4],
	[5, 4],
	[5, 5],
	[6, 5],
	[6, 6],
	[0, 0],
	[8, 5],
	[8, 6],
	[8, 8],
	[10, 5],
	[10, 6],
	[10, 8],
	[10, 10],
	[12, 10],
	[12, 12],
];
for (const base of [186, 204]) {
	SIZES.forEach((size, i) => {
		if (size[0] > 0) {
			BLOCKS[base + i] = size;
		}
	});
}

export const astcBlock = (pixelType: number): [number, number] | undefined =>
	BLOCKS[pixelType];

const ASTC_MAGIC = [0x13, 0xab, 0xa1, 0x5c];
const BLOCK_BYTES = 16;

/** The bytes of a .astc file: 16-byte header plus the block data. */
export function astcFile(
	width: number,
	height: number,
	block: [number, number],
	data: Uint8Array
): Uint8Array {
	const blocks =
		Math.ceil(width / block[0]) * Math.ceil(height / block[1]) * BLOCK_BYTES;
	if (data.length < blocks) {
		throw new Error(`ASTC data is ${data.length} bytes, needs ${blocks}`);
	}
	const out = new Uint8Array(16 + blocks);
	out.set(ASTC_MAGIC);
	out.set([block[0], block[1], 1], 4);
	const put24 = (at: number, value: number) => {
		out[at] = value % 256;
		out[at + 1] = Math.floor(value / 256) % 256;
		out[at + 2] = Math.floor(value / 65_536) % 256;
	};
	put24(7, width);
	put24(10, height);
	put24(13, 1);
	out.set(data.subarray(0, blocks), 16);
	return out;
}

const KTX_HEADER = 64;
const GL_UNSIGNED_BYTE = 0x14_01;
/**
 * GL formats astcenc writes and their channel count. It drops channels the
 * image does not need: RGB without alpha, and for grey images one channel
 * (grey, as GL_RED) or two (grey and alpha, as GL_RG).
 */
const CHANNELS = new Map<number, number>([
	[0x19_03, 1], // GL_RED
	[0x19_07, 3], // GL_RGB
	[0x19_08, 4], // GL_RGBA
	[0x19_09, 1], // GL_LUMINANCE
	[0x19_0a, 2], // GL_LUMINANCE_ALPHA
	[0x82_27, 2], // GL_RG
]);

/** One pixel of `channels` bytes at `from` as RGBA. */
function pixel(
	bytes: Uint8Array,
	from: number,
	channels: number
): [number, number, number, number] {
	const at = (i: number) => bytes[from + i] as number;
	if (channels <= 2) {
		return [at(0), at(0), at(0), channels === 2 ? at(1) : 255];
	}
	return [at(0), at(1), at(2), channels === 4 ? at(3) : 255];
}

/**
 * Reads an uncompressed 8-bit KTX 1 file (one level, one face; grey, grey
 * and alpha, RGB or RGBA) as RGBA. The KTX 1 spec pads rows to 4 bytes but astcenc writes them unpadded,
 * so the row stride is taken from the stored image size.
 */
export function readKtxRgba(bytes: Uint8Array): RgbaImage {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (view.getUint32(12, true) !== 0x04_03_02_01) {
		throw new Error("KTX file is not little endian");
	}
	const type = view.getUint32(16, true);
	const format = view.getUint32(32, true);
	const channels = CHANNELS.get(format);
	if (type !== GL_UNSIGNED_BYTE || channels === undefined) {
		throw new Error(
			`KTX is not 8-bit grey, RGB or RGBA (type ${type}, format ${format})`
		);
	}
	const width = view.getUint32(36, true);
	const height = view.getUint32(40, true);
	const sizeAt = KTX_HEADER + view.getUint32(60, true);
	const size = view.getUint32(sizeAt, true);
	const rowBytes = size / height;
	const packed = width * channels;
	if (!(rowBytes === packed || rowBytes === Math.ceil(packed / 4) * 4)) {
		throw new Error(`KTX image size ${size} does not match ${width}x${height}`);
	}
	const data = new Uint8Array(width * height * 4);
	for (let y = 0; y < height; y += 1) {
		const row = sizeAt + 4 + y * rowBytes;
		for (let x = 0; x < width; x += 1) {
			data.set(pixel(bytes, row + x * channels, channels), (y * width + x) * 4);
		}
	}
	return { data, height, width };
}

/** Decodes ASTC blocks to RGBA8 with astcenc (`-dl`: LDR, linear). */
export function decodeAstc(
	astcenc: string,
	width: number,
	height: number,
	block: [number, number],
	data: Uint8Array
): RgbaImage {
	const dir = mkdtempSync(join(tmpdir(), "mocodb-astc-"));
	try {
		const input = join(dir, "in.astc");
		const output = join(dir, "out.ktx");
		writeFileSync(input, astcFile(width, height, block, data));
		const run = spawnMeasured([astcenc, "-dl", input, output, "-silent"]);
		noteChildPeak(run.resourceUsage?.maxRSS ?? 0);
		if (run.exitCode !== 0) {
			throw new Error(
				`astcenc failed (${run.exitCode}): ${run.stderr.toString() || run.stdout.toString()}`
			);
		}
		return readKtxRgba(new Uint8Array(readFileSync(output)));
	} finally {
		rmSync(dir, { force: true, recursive: true });
	}
}

/** Version line of the astcenc binary, for the art manifest. */
export function astcencVersion(astcenc: string): string {
	const run = spawnSync(astcenc, ["-help"], { encoding: "utf8" });
	const line = `${run.stdout}`
		.split("\n")
		.find((text) => text.includes("astcenc"));
	return line?.trim() ?? "unknown";
}
