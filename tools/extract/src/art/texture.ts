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

/**
 * Decodes one texture of an .sc file to RGBA. `readFile` returns the bytes of
 * an external texture file named by the .sc (for example "ui_0.sctx").
 */
export function decodeScTexture(
	texture: ScTexture,
	readFile: (name: string) => Uint8Array,
	astcenc: string
): RgbaImage {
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
