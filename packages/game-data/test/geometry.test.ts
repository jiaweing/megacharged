import { describe, expect, test } from "bun:test";

import { HALF_TILE_QUARTERS, TileShape } from "../src/geometry/outline";
import { polylabel } from "../src/geometry/polylabel";
import {
	distanceToShape,
	ringsBox,
	shapeArea,
	signedArea,
} from "../src/geometry/ring";
import { simplifyRing, simplifyShape } from "../src/geometry/simplify";

describe("tile outlines", () => {
	test("a box is one ring of its four corners", () => {
		const rings = new TileShape().addBox(2, 3, 4, 2).outline();
		expect(rings).toEqual([[2, 3, 6, 3, 6, 5, 2, 5]]);
		expect(signedArea(rings[0] ?? [])).toBe(8);
	});

	test("a frame has an outer ring and a hole wound the other way", () => {
		const shape = new TileShape()
			.addBox(0, 0, 3, 1)
			.addBox(0, 2, 3, 1)
			.addTile(0, 1)
			.addTile(2, 1);
		const rings = shape.outline();
		expect(rings).toHaveLength(2);
		const areas = rings.map(signedArea).sort((a, b) => a - b);
		expect(areas).toEqual([-1, 9]);
		expect(shapeArea(rings)).toBe(shape.area);
		expect(distanceToShape({ x: 1.5, y: 1.5 }, rings)).toBeLessThan(0);
		expect(distanceToShape({ x: 0.5, y: 0.5 }, rings)).toBeGreaterThan(0);
	});

	test("tiles that touch at one corner stay two simple rings", () => {
		const rings = new TileShape().addTile(0, 0).addTile(1, 1).outline();
		expect(rings).toEqual([
			[0, 0, 1, 0, 1, 1, 0, 1],
			[1, 1, 2, 1, 2, 2, 1, 2],
		]);
	});

	test("half tiles fill the corner their number names", () => {
		const corners: Record<number, number[]> = {
			// 1 top left: the triangle of the top left, top right and bottom left corners.
			1: [0, 0, 1, 0, 0, 1],
			// 2 top right.
			2: [0, 0, 1, 0, 1, 1],
			// 3 bottom right.
			3: [1, 0, 1, 1, 0, 1],
			// 4 bottom left.
			4: [0, 0, 1, 1, 0, 1],
		};
		for (const [corner, ring] of Object.entries(corners)) {
			const shape = new TileShape().addHalfTile(0, 0, Number(corner));
			expect(shape.area).toBe(0.5);
			const [traced] = shape.outline();
			const points = (r: number[]) =>
				Array.from(
					{ length: r.length / 2 },
					(_, i) => `${r[i * 2]},${r[i * 2 + 1]}`
				).sort();
			expect(points(traced ?? [])).toEqual(points(ring));
		}
		expect(Object.keys(HALF_TILE_QUARTERS)).toEqual(["1", "2", "3", "4"]);
	});

	test("a half tile next to a box cuts its corner on the diagonal", () => {
		// Tangled Tunnels style: the half tile at (0, 0) fills the side that touches the box right of it and below it.
		const shape = new TileShape()
			.addBox(1, 0, 2, 2)
			.addBox(0, 1, 1, 1)
			.addHalfTile(0, 0, 3);
		expect(shape.outline()).toEqual([[1, 0, 3, 0, 3, 2, 0, 2, 0, 1]]);
		expect(shape.area).toBe(5.5);
	});
});

describe("polylabel", () => {
	test("an L shape gets a point inside, far from the edges, not the box centre", () => {
		// 10 by 10 with the top right 8 by 8 cut away: the box centre (5, 5) is outside.
		const rings = [[0, 0, 2, 0, 2, 8, 10, 8, 10, 10, 0, 10]];
		expect(distanceToShape({ x: 5, y: 5 }, rings)).toBeLessThan(0);
		const point = polylabel(rings);
		expect(point).toBeDefined();
		expect(distanceToShape(point ?? { x: 0, y: 0 }, rings)).toBeGreaterThan(
			0.95
		);
	});

	test("a frame puts the label in its band, not in the hole", () => {
		const rings = new TileShape()
			.addBox(0, 0, 9, 3)
			.addBox(0, 6, 9, 3)
			.addBox(0, 3, 3, 3)
			.addBox(6, 3, 3, 3)
			.outline();
		const point = polylabel(rings);
		// The roomiest spot is a corner of the band: a circle touching both outer
		// sides and the hole's corner, radius 3 * sqrt(2) / (1 + sqrt(2)).
		const corner = (3 * Math.SQRT2) / (1 + Math.SQRT2);
		expect(distanceToShape(point ?? { x: 4.5, y: 4.5 }, rings)).toBeCloseTo(
			corner,
			1
		);
	});

	test("a shape without area has no label point", () => {
		expect(polylabel([])).toBeUndefined();
		expect(polylabel([[0, 0, 4, 0, 8, 0]])).toBeUndefined();
	});
});

describe("simplify", () => {
	const wobbly = [
		0, 0, 5, 0.05, 10, 0, 10.05, 5, 10, 10, 5, 9.96, 0, 10, 0.04, 5,
	];

	test("points within the tolerance go, the corners stay", () => {
		const simple = simplifyRing(wobbly, 0.1);
		expect(simple).toEqual([0, 0, 10, 0, 10, 10, 0, 10]);
		expect(simplifyRing(wobbly, 0)).toEqual(wobbly);
	});

	test("a ring smaller than the tolerance can show is dropped", () => {
		const tiny = [0, 0, 0.2, 0, 0.2, 0.2, 0, 0.2];
		expect(simplifyRing(tiny, 1)).toBeUndefined();
		expect(simplifyShape([wobbly, tiny], 1)).toHaveLength(1);
	});

	test("the box around rings covers every point", () => {
		expect(ringsBox([wobbly])).toEqual({
			maxX: 10.05,
			maxY: 10,
			minX: 0,
			minY: 0,
		});
		expect(ringsBox([])).toBeUndefined();
	});
});
