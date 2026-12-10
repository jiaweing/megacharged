import { astcBlock, decodeAstc } from "./astc";
import type { RgbaImage } from "./image";
import type { ScTexture } from "./sc2";
import { parseSctx } from "./sctx";

/** Uncompressed Supercell pixel types (ScPixel.hpp) and their bytes per pixel. */
const RGBA8 = new Set([70, 71]);
const LUMINANCE = 264;
const LUMINANCE_ALPHA = 265;
const RGB8 = new Set([266, 267]);

function expandRaw(
	pixelType: number,
	width: number,
	height: number,
	data: Uint8Array
): RgbaImage | undefined {
	const count = width * height;
	const out = new Uint8Array(count * 4);
	const channels = (read: (i: number) => [number, number, number, number]) => {
		for (let i = 0; i < count; i += 1) {
			out.set(read(i), i * 4);
		}
		return { data: out, height, width };
	};
	const at = (i: number) => data[i] as number;
	if (RGBA8.has(pixelType)) {
		return { data: data.slice(0, count * 4), height, width };
	}
	if (RGB8.has(pixelType)) {
		return channels((i) => [at(i * 3), at(i * 3 + 1), at(i * 3 + 2), 255]);
	}
	if (pixelType === LUMINANCE) {
		return channels((i) => [at(i), at(i), at(i), 255]);
	}
	if (pixelType === LUMINANCE_ALPHA) {
		return channels((i) => [at(i * 2), at(i * 2), at(i * 2), at(i * 2 + 1)]);
	}
}

/** ASTC block sizes in glInternalFormat order (KHR_texture_compression_astc). */
const KTX_ASTC_BLOCKS: [number, number][] = [
	[4, 4],
	[5, 4],
	[5, 5],
	[6, 5],
	[6, 6],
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
const GL_ASTC_RGBA = 0x93_b0;
const GL_ASTC_SRGB = 0x93_d0;
const KTX_MAGIC = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x31, 0x31, 0xbb];
const KTX_HEAD = 64;

/** Block size of an ASTC glInternalFormat, or undefined for another format. */
export function ktxAstcBlock(format: number): [number, number] | undefined {
	for (const base of [GL_ASTC_RGBA, GL_ASTC_SRGB]) {
		const block = KTX_ASTC_BLOCKS[format - base];
		if (format >= base && block) {
			return block;
		}
	}
}

/** Size, format and first mip level of a KTX 1 file. */
export function readKtx(bytes: Uint8Array): {
	data: Uint8Array;
	format: number;
	height: number;
	width: number;
} {
	if (
		bytes.length < KTX_HEAD + 4 ||
		KTX_MAGIC.some((byte, i) => bytes[i] !== byte)
	) {
		throw new Error("not a KTX 1 file");
	}
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const little = view.getUint32(12, true) === 0x04_03_02_01;
	const u32 = (offset: number) => view.getUint32(offset, little);
	const keyValueBytes = u32(60);
	const at = KTX_HEAD + keyValueBytes;
	const size = u32(at);
	if (at + 4 + size > bytes.length) {
		throw new Error("KTX image data passes the end of the file");
	}
	return {
		data: bytes.subarray(at + 4, at + 4 + size),
		format: u32(28),
		height: u32(40),
		width: u32(36),
	};
}

/** Classic .sc pixel types (SupercellFlash ScPixel) to RGBA. */
function expandClassic(
	pixelType: number,
	width: number,
	height: number,
	data: Uint8Array
): RgbaImage {
	const count = width * height;
	const out = new Uint8Array(count * 4);
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const at = (i: number) => data[i] as number;
	const u16 = (i: number) => view.getUint16(i * 2, true);
	const five = (value: number) => Math.round((value * 255) / 31);
	const six = (value: number) => Math.round((value * 255) / 63);
	/** `length` bits of `value` starting at bit `shift`. */
	const bits = (value: number, shift: number, length: number) =>
		Math.floor(value / 2 ** shift) % 2 ** length;
	const read: Record<number, (i: number) => [number, number, number, number]> =
		{
			0: (i) => [at(i * 4), at(i * 4 + 1), at(i * 4 + 2), at(i * 4 + 3)],
			1: (i) => [at(i * 4), at(i * 4 + 1), at(i * 4 + 2), at(i * 4 + 3)],
			2: (i) => {
				const p = u16(i);
				return [
					bits(p, 12, 4) * 17,
					bits(p, 8, 4) * 17,
					bits(p, 4, 4) * 17,
					bits(p, 0, 4) * 17,
				];
			},
			3: (i) => {
				const p = u16(i);
				return [
					five(bits(p, 11, 5)),
					five(bits(p, 6, 5)),
					five(bits(p, 1, 5)),
					bits(p, 0, 1) * 255,
				];
			},
			4: (i) => {
				const p = u16(i);
				return [
					five(bits(p, 11, 5)),
					six(bits(p, 5, 6)),
					five(bits(p, 0, 5)),
					255,
				];
			},
			6: (i) => [at(i * 2 + 1), at(i * 2 + 1), at(i * 2 + 1), at(i * 2)],
			10: (i) => [at(i), at(i), at(i), 255],
		};
	const pixel = read[pixelType];
	if (!pixel) {
		throw new Error(`classic .sc pixel type ${pixelType} is not supported`);
	}
	const bytes = { 0: 4, 1: 4, 10: 1 }[pixelType] ?? 2;
	if (data.length < count * bytes) {
		throw new Error(
			`classic .sc texture has ${data.length} bytes, ${width} x ${height} needs ${count * bytes}`
		);
	}
	for (let i = 0; i < count; i += 1) {
		out.set(pixel(i), i * 4);
	}
	return { data: out, height, width };
}

/** Reorders pixels stored in 32 x 32 blocks (left to right, top to bottom) into rows. */
export function unblock(image: RgbaImage, block = 32): RgbaImage {
	const { height, width } = image;
	const out = new Uint8Array(image.data.length);
	let source = 0;
	for (let by = 0; by < height; by += block) {
		for (let bx = 0; bx < width; bx += block) {
			for (let y = by; y < Math.min(by + block, height); y += 1) {
				for (let x = bx; x < Math.min(bx + block, width); x += 1) {
					out.set(
						image.data.subarray(source * 4, source * 4 + 4),
						(y * width + x) * 4
					);
					source += 1;
				}
			}
		}
	}
	return { data: out, height, width };
}

function decodeClassic(texture: ScTexture, astcenc: string): RgbaImage {
	if (texture.classic?.ktx) {
		const ktx = readKtx(texture.data);
		const block = ktxAstcBlock(ktx.format);
		if (!block) {
			throw new Error(
				`KTX texture format 0x${ktx.format.toString(16)} is not supported (only ASTC)`
			);
		}
		return decodeAstc(astcenc, ktx.width, ktx.height, block, ktx.data);
	}
	const image = expandClassic(
		texture.pixelType,
		texture.width,
		texture.height,
		texture.data
	);
	return texture.classic?.blocks ? unblock(image) : image;
}

/**
 * Decodes one texture of an .sc file to RGBA. `readFile` returns the bytes of
 * an external texture file named by the .sc (for example "ui_0.sctx").
 */
export function decodeScTexture(
	texture: ScTexture,
	readFile: (name: string) => Uint8Array,
	astcenc: string
): RgbaImage {
	if (texture.classic) {
		return decodeClassic(texture, astcenc);
	}
	if (!texture.external?.endsWith(".sctx")) {
		throw new Error(
			`texture ${texture.external ?? "(inline)"} is not an .sctx file; only .sctx textures are supported`
		);
	}
	const sctx = parseSctx(readFile(texture.external));
	const level = sctx.data.subarray(sctx.levels[0]?.offset ?? 0);
	const block = astcBlock(sctx.pixelType);
	if (block) {
		return decodeAstc(astcenc, sctx.width, sctx.height, block, level);
	}
	const raw = expandRaw(sctx.pixelType, sctx.width, sctx.height, level);
	if (!raw) {
		throw new Error(
			`${texture.external}: pixel type ${sctx.pixelType} is not supported`
		);
	}
	return raw;
}
