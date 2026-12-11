import { describe, expect, test } from "bun:test";

import { groundFromLayout } from "../src/import/key-swatches";
import type { ExtractedMap } from "../src/import/load";
import { withoutLooseGround } from "../src/import/loose-ground";
import { layoutPng, placement } from "./import-fixtures";

/*
 * A made-up 20 by 10 map: the main ground in the box x 8 to 19 (120 tiles), a
 * loose strip at x 0, y 1 to 6 (6 tiles, 5% of 120) with nothing on it, a one tile island at x 4, y 8 that a
 * prefab stands on, and a two tile island at x 4 to 5, y 1 under a zone's box.
 */
const ROWS = [
	"........############",
	"#...##..############",
	"#.......############",
	"#.......############",
	"#.......############",
	"#.......############",
	"#.......############",
	"........############",
	"....#...############",
	"........############",
];
const WIDTH = 20;
const HEIGHT = 10;

const map = (content: Partial<ExtractedMap> = {}): ExtractedMap => ({
	height: HEIGHT,
	markerLayers: [],
	name: "made_up",
	prefabs: [],
	scripts: [],
	width: WIDTH,
	zoneNames: [],
	zones: [],
	...content,
});

const groundAt = (png: Uint8Array, x: number, y: number): number =>
	groundFromLayout(png, WIDTH, HEIGHT, 4)?.ground[y * WIDTH + x] ?? -1;

describe("loose ground", () => {
	const png = layoutPng(ROWS);

	test("a piece apart from the main ground with nothing on it is dropped, the rest stays", () => {
		const out = withoutLooseGround(
			png,
			map({
				prefabs: [
					{ code: 1, name: "pf_crate", rotation: 0, scale: 1, x: 4.5, y: 8.5 },
				],
				zones: [placement("Zone_Grub", 3, 0, 4, 1)],
			}),
			4
		);
		expect([1, 2, 3, 4, 5, 6].map((y) => groundAt(out, 0, y))).toEqual([
			0, 0, 0, 0, 0, 0,
		]);
		expect(groundAt(out, 4, 8)).toBe(1);
		expect(groundAt(out, 4, 1)).toBe(1);
		expect(groundAt(out, 5, 1)).toBe(1);
		expect(groundAt(out, 10, 5)).toBe(1);
	});

	test("a marker layer point keeps its piece too", () => {
		const out = withoutLooseGround(
			png,
			map({ markerLayers: [{ id: "layer", points: [{ x: 0.5, y: 3.5 }] }] }),
			4
		);
		expect(groundAt(out, 0, 3)).toBe(1);
		expect(groundAt(out, 4, 8)).toBe(0);
	});

	test("a piece over 5% of the main piece's tiles stays: 7 of 120", () => {
		const longer = layoutPng(
			ROWS.map((row, y) => (y === 7 ? `#${row.slice(1)}` : row))
		);
		expect(groundAt(withoutLooseGround(longer, map(), 4), 0, 3)).toBe(1);
		expect(groundAt(withoutLooseGround(png, map(), 4), 0, 3)).toBe(0);
	});

	test("one piece of ground, or an image of another size, comes back as is", () => {
		const one = layoutPng(ROWS.map((row) => `........${row.slice(8)}`));
		expect(withoutLooseGround(one, map(), 4)).toBe(one);
		expect(withoutLooseGround(png, map({ width: 21 }), 4)).toBe(png);
	});
});
