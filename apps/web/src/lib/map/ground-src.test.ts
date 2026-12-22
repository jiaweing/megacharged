/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { groundSizes, groundSrcSet, groundUrl } from "./ground-src";
import { levelRange, UNIT } from "./zoom-level";

const PATH = "/api/art/map/area/old-town.webp?v=ab12";

describe("ground sources", () => {
	test("keep the kind, the slug and the version of the art", () => {
		expect(groundUrl(PATH, "384")).toBe(
			"/ground/384/area/old-town.webp?v=ab12"
		);
		expect(groundUrl("/elsewhere/old-town.webp", "384")).toBeUndefined();
	});

	test("offer only widths under the art's own, and the art's own", () => {
		expect(groundSrcSet({ art: { path: PATH, width: 2048 } })).toBe(
			[
				"/ground/384/area/old-town.webp?v=ab12 384w",
				"/ground/768/area/old-town.webp?v=ab12 768w",
				"/ground/full/area/old-town.webp?v=ab12 2048w",
			].join(", ")
		);
		expect(groundSrcSet({ art: { path: PATH, width: 384 } })).toBe(
			"/ground/full/area/old-town.webp?v=ab12 384w"
		);
	});

	test("a ground without art has none", () => {
		expect(groundSrcSet({ maskUrl: "/mask.png" })).toBeUndefined();
	});
});

describe("ground sizes", () => {
	test("before layout: the ground's share of the whole map fitted in the window", () => {
		expect(
			groundSizes(200, {
				level: Number.NEGATIVE_INFINITY,
				worldH: 1600,
				worldW: 800,
			})
		).toBe("min(25vw, 12.5vh)");
	});

	test("after layout: the widest the ground gets at the level", () => {
		const level = 12;
		expect(groundSizes(50 * UNIT, { level, worldH: 1600, worldW: 800 })).toBe(
			`${Math.ceil(50 * levelRange(level).hi)}px`
		);
	});
});
