import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import sharp from "sharp";

import { ART_HASH_LENGTH } from "./art-files";
import { cropImage, opaqueBounds, padToSquare, type RgbaImage } from "./image";

/**
 * Web files of the art: WebP, named by content hash so a file never changes
 * under its name and can be cached for a year.
 */

export interface ArtVariants {
	/** Size label ("96", "640", "full") to file name in the files folder. */
	files: Record<string, string>;
	height: number;
	width: number;
}

export const WEBP_OPTIONS = {
	alphaQuality: 90,
	effort: 5,
	quality: 84,
} as const;
/** Transparent margin around square icons, as a share of the side. */
const ICON_MARGIN = 0.04;

export const ICON_SIZES = [96, 256] as const;
export const UI_SIZES = [64, 128] as const;
export const COVER_SIZES = [640, 1280] as const;

const raw = (image: RgbaImage) =>
	sharp(image.data, {
		raw: { channels: 4, height: image.height, width: image.width },
	});

/** Writes WebP bytes into the files folder under their content hash name. */
export function storeArtFile(dir: string, bytes: Buffer): string {
	const name = `${createHash("sha256").update(bytes).digest("hex").slice(0, ART_HASH_LENGTH)}.webp`;
	const path = join(dir, name);
	if (!existsSync(path)) {
		mkdirSync(dir, { recursive: true });
		writeFileSync(path, bytes);
	}
	return name;
}

/** Trimmed, centred square icon at each size (transparent background). */
export async function writeSquareVariants(
	dir: string,
	image: RgbaImage,
	sizes: readonly number[]
): Promise<ArtVariants | undefined> {
	const box = opaqueBounds(image, 8);
	if (!box) {
		return;
	}
	const square = padToSquare(cropImage(image, box));
	const entries = await Promise.all(
		sizes.map(async (size) => {
			const inner = Math.max(1, Math.round(size * (1 - 2 * ICON_MARGIN)));
			const pad = Math.floor((size - inner) / 2);
			const bytes = await raw(square)
				.resize(inner, inner, { kernel: "lanczos3" })
				.extend({
					background: { alpha: 0, b: 0, g: 0, r: 0 },
					bottom: size - inner - pad,
					left: pad,
					right: size - inner - pad,
					top: pad,
				})
				.webp(WEBP_OPTIONS)
				.toBuffer();
			return [String(size), storeArtFile(dir, bytes)] as const;
		})
	);
	const files: Record<string, string> = Object.fromEntries(entries);
	return { files, height: square.height, width: square.width };
}

/** Wide picture at each width (never wider than the original) plus "full". */
export async function writeWideVariants(
	dir: string,
	image: RgbaImage,
	widths: readonly number[]
): Promise<ArtVariants> {
	const entries = await Promise.all(
		widths.map(async (width) => {
			const bytes = await raw(image)
				.resize(Math.min(width, image.width), undefined, { kernel: "lanczos3" })
				.webp(WEBP_OPTIONS)
				.toBuffer();
			return [String(width), storeArtFile(dir, bytes)] as const;
		})
	);
	const files: Record<string, string> = Object.fromEntries(entries);
	files.full = storeArtFile(
		dir,
		await raw(image).webp(WEBP_OPTIONS).toBuffer()
	);
	return { files, height: image.height, width: image.width };
}

/** One image at its own size. */
export async function writeSingle(
	dir: string,
	image: RgbaImage
): Promise<ArtVariants> {
	const files = {
		full: storeArtFile(dir, await raw(image).webp(WEBP_OPTIONS).toBuffer()),
	};
	return { files, height: image.height, width: image.width };
}

/** Small copy for colour sampling. */
export async function thumbnail(
	image: RgbaImage,
	width: number
): Promise<RgbaImage> {
	const { data, info } = await raw(image)
		.resize(Math.min(width, image.width))
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	return { data: new Uint8Array(data), height: info.height, width: info.width };
}

export const imageTools = (): Record<string, string> => ({
	libvips: sharp.versions.vips,
	libwebp: sharp.versions.webp ?? "unknown",
	sharp: sharp.versions.sharp,
});
