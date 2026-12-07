import type { StoredStill } from "@mocodb/game-data/art";
import { STILL_PIXELS } from "@mocodb/game-data/still-render";
import sharp from "sharp";

import { storeArtFile, WEBP_OPTIONS } from "../art/encode";
import type { RgbaImage } from "../art/image";

/**
 * Turns the drawn 2x PNG of a still into its web files: WebP at 2x and 1x,
 * named by content hash like every other art file (so the server's art
 * route and the import's prune rule treat them the same), plus the colour
 * and blur the cards show while the still loads.
 */

/** Side of the blurred copy; with WebP that is a few hundred bytes. */
const BLUR_SIDE = 12;
const BLUR_WEBP = { alphaQuality: 60, effort: 6, quality: 50 } as const;
/** Side of the copy the main colour is read from. */
const COLOR_SIDE = 64;
/** Pixels at or under this alpha are background. */
const MIN_ALPHA = 24;
/** Bits kept per channel when colours are grouped. */
const BUCKET_BITS = 4;
const FALLBACK_COLOR = "#000000";
/**
 * A drawing with less of the square covered than this shows nothing a
 * reader could recognise (14.4.0: the invasion portal, a rig without a
 * visible mesh, covers 0%; the thinnest real model covers about 4%).
 */
export const MIN_VISIBLE_SHARE = 0.005;

/** Share of the image's pixels that are not background. */
export function visibleShare(image: RgbaImage): number {
	let visible = 0;
	for (let index = 3; index < image.data.length; index += 4) {
		if ((image.data[index] ?? 0) > MIN_ALPHA) {
			visible += 1;
		}
	}
	return visible / (image.width * image.height);
}

const hex = (value: number): string =>
	Math.round(value).toString(16).padStart(2, "0");

/**
 * The main colour of an image: pixels are grouped by their colour with
 * BUCKET_BITS per channel, weighted by alpha, and the mean of the heaviest
 * group is the answer. Transparent pixels do not count.
 */
export function dominantColor(image: RgbaImage): string {
	const levels = 2 ** BUCKET_BITS;
	const bucket = (channel: number): number =>
		Math.floor((channel * levels) / 256);
	const groups = new Map<number, [number, number, number, number]>();
	for (let index = 0; index < image.data.length; index += 4) {
		const alpha = image.data[index + 3] ?? 0;
		if (alpha <= MIN_ALPHA) {
			continue;
		}
		const r = image.data[index] ?? 0;
		const g = image.data[index + 1] ?? 0;
		const b = image.data[index + 2] ?? 0;
		const key = (bucket(r) * levels + bucket(g)) * levels + bucket(b);
		const group = groups.get(key) ?? [0, 0, 0, 0];
		group[0] += r * alpha;
		group[1] += g * alpha;
		group[2] += b * alpha;
		group[3] += alpha;
		groups.set(key, group);
	}
	let best: [number, number, number, number] | undefined;
	for (const group of groups.values()) {
		if (!best || group[3] > best[3]) {
			best = group;
		}
	}
	if (!best) {
		return FALLBACK_COLOR;
	}
	const [r, g, b, weight] = best;
	return `#${hex(r / weight)}${hex(g / weight)}${hex(b / weight)}`;
}

async function rgba(png: Uint8Array, side: number): Promise<RgbaImage> {
	const { data, info } = await sharp(png)
		.resize(side, side, { kernel: "lanczos3" })
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	return { data: new Uint8Array(data), height: info.height, width: info.width };
}

/**
 * Writes the still's files into `filesDir` and returns its stored form.
 * A drawing with nothing visible is refused before any file is written, so
 * the record keeps its 2D art instead of showing an empty plate.
 */
export async function encodeStill(
	filesDir: string,
	png: Uint8Array
): Promise<StoredStill> {
	const one = STILL_PIXELS["1x"];
	const two = STILL_PIXELS["2x"];
	const [twoBytes, oneBytes, blurBytes, sample] = await Promise.all([
		sharp(png)
			.resize(two, two, { kernel: "lanczos3" })
			.webp(WEBP_OPTIONS)
			.toBuffer(),
		sharp(png)
			.resize(one, one, { kernel: "lanczos3" })
			.webp(WEBP_OPTIONS)
			.toBuffer(),
		sharp(png).resize(BLUR_SIDE, BLUR_SIDE).webp(BLUR_WEBP).toBuffer(),
		rgba(png, COLOR_SIDE),
	]);
	if (visibleShare(sample) < MIN_VISIBLE_SHARE) {
		throw new Error("nothing visible in the drawing (no visible mesh)");
	}
	return {
		blur: `data:image/webp;base64,${blurBytes.toString("base64")}`,
		color: dominantColor(sample),
		files: {
			"1x": storeArtFile(filesDir, oneBytes),
			"2x": storeArtFile(filesDir, twoBytes),
		},
		height: one,
		width: one,
	};
}
