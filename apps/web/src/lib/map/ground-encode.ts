import { createHash } from "node:crypto";

/**
 * The outline of a map's art (./ground-src.ts): its transparency kept to the
 * last step, its colours, which the map paints over, dropped. Lossless, so
 * the edge on screen is the art's own. Server only.
 *
 * Only for the narrow sizes: an outline takes about 28 bytes of memory per
 * pixel to make, 270 MB for a map of 3200 by 3200 pixels, and the web server
 * has 512 MB (.github/ground/memory.mjs measures it).
 */

/** Made outlines kept in memory: every map of the game in its two sizes is about a megabyte. */
const KEPT = 240;

type Bytes = Uint8Array<ArrayBuffer>;

const made = new Map<string, Promise<Bytes>>();

/** The last outline in line: they are made one at a time, as each unpacks a whole map. */
let last: Promise<unknown> = Promise.resolve();

function inLine<T>(work: () => Promise<T>): Promise<T> {
	const turn = last.then(work);
	last = turn.catch(() => undefined);
	return turn;
}

async function encode(art: Bytes, width: number): Promise<Bytes> {
	const { default: sharp } = await import("sharp");
	const { data, info } = await sharp(art)
		.resize({ width, withoutEnlargement: true })
		.ensureAlpha()
		.extractChannel(3)
		.raw()
		.toBuffer({ resolveWithObject: true });
	const { height, width: wide } = info;
	const outline = await sharp({
		create: { background: "#000", channels: 3, height, width: wide },
	})
		.joinChannel(data, { raw: { channels: 1, height, width: wide } })
		.webp({ lossless: true })
		.toBuffer();
	return Uint8Array.from(outline);
}

/**
 * The outline of `art` at most `width` pixels wide. Kept by the art's
 * content, so new art is never answered with an old outline and two readers
 * at once make it once. Rejects when the art cannot be read.
 */
export function groundOutline(art: Bytes, width: number): Promise<Bytes> {
	const key = `${createHash("sha256").update(art).digest("base64url")}.${width}`;
	const known = made.get(key);
	if (known) {
		return known;
	}
	const outline = inLine(() => encode(art, width));
	made.set(key, outline);
	outline.catch(() => made.delete(key));
	const [oldest] = made.keys();
	if (made.size > KEPT && oldest !== undefined) {
		made.delete(oldest);
	}
	return outline;
}
