import { describe, expect, test } from "bun:test";

import { artShortcuts } from "../src/art";

describe("art shortcuts icon", () => {
	test("links the 256 px icon when there is one", () => {
		const { iconUrl } = artShortcuts("boss", "big-red", {
			icon: { files: { "64": "a.webp", "128": "b.webp", "256": "c.webp" } },
		});
		expect(iconUrl).toBe("/api/art/icon/boss/big-red/256.webp?v=c");
	});

	test("falls back to the largest size for art drawn under 256 px", () => {
		// The portal glyph of the Kitty Portal and the other invasion portals
		// is 78 px, so the import stores only 64 and 128.
		const { iconUrl } = artShortcuts("boss", "kitty-portal", {
			icon: { files: { "64": "glyph64.webp", "128": "glyph128.webp" } },
		});
		expect(iconUrl).toBe("/api/art/icon/boss/kitty-portal/128.webp?v=glyph128");
	});

	test("no icon files, no icon", () => {
		expect(artShortcuts("boss", "x", { icon: { files: {} } }).iconUrl).toBe(
			undefined
		);
		expect(artShortcuts("boss", "x", undefined).iconUrl).toBe(undefined);
	});
});
