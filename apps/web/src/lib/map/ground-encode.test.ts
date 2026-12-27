/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import sharp from "sharp";

import { groundOutline } from "./ground-encode";

/** Art of 8 by 4 pixels in one colour, its transparency rising from pixel to pixel. */
async function art(): Promise<Uint8Array<ArrayBuffer>> {
	const pixels = Buffer.alloc(8 * 4 * 4);
	for (let i = 0; i < 8 * 4; i += 1) {
		pixels.set([200, 90, 30, i * 8], i * 4);
	}
	const bytes = await sharp(pixels, {
		raw: { channels: 4, height: 4, width: 8 },
	})
		.webp({ exact: true, lossless: true })
		.toBuffer();
	return Uint8Array.from(bytes);
}

const alphaOf = (bytes: Uint8Array): Promise<Buffer> =>
	sharp(bytes).ensureAlpha().extractChannel(3).raw().toBuffer();

describe("groundOutline", () => {
	test("keeps every step of the transparency at the art's own size", async () => {
		const source = await art();
		const outline = await groundOutline(source, 8);
		expect(await alphaOf(outline)).toEqual(await alphaOf(source));
	});

	test("narrows to the width asked for, never widens", async () => {
		const source = await art();
		const small = await sharp(await groundOutline(source, 4)).metadata();
		expect([small.width, small.height]).toEqual([4, 2]);
		const wide = await sharp(await groundOutline(source, 384)).metadata();
		expect(wide.width).toBe(8);
	});

	test("rejects what is not a picture, each time it is asked", async () => {
		const junk = Uint8Array.from([1, 2, 3]);
		await expect(groundOutline(junk, 8)).rejects.toThrow();
		await expect(groundOutline(junk, 8)).rejects.toThrow();
	});
});
