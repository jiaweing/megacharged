/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { estimateWidth, ZONE_NAME } from "./label-measure";
import { type LabelObstacle, placeLabels } from "./label-place";
import { type ZoneLabelInput, zoneLabelItem } from "./zone-labels";

/** A square zone of `side` tiles from 0,0, named on its centre. */
const square = (id: string, side: number, must?: boolean): ZoneLabelInput => ({
	id,
	must,
	rank: 60,
	rings: [[0, 0, side, 0, side, side, 0, side]],
	room: side / 2,
	width: estimateWidth("Fog", ZONE_NAME),
	x: side / 2,
	y: side / 2,
});

const RANGE = { hi: 4 * 2 ** 0.25, lo: 4 };
const pin = (x: number, y: number): LabelObstacle => ({
	dx: 0,
	dy: 0,
	hh: 14,
	hw: 14,
	x,
	y,
});

const place = (zones: ZoneLabelInput[], obstacles: LabelObstacle[] = []) => {
	const items = zones.flatMap((zone) => zoneLabelItem(zone, RANGE.lo) ?? []);
	return placeLabels(items, obstacles, RANGE);
};

describe("zone names", () => {
	test("a name with nothing on it stays on its point", () => {
		const spot = place([square("a", 40)]).get("zone:a");
		expect(spot).toMatchObject({ side: "point", x: 20, y: 20 });
	});

	test("a name too big for its zone is left out", () => {
		expect(place([square("a", 2)]).size).toBe(0);
	});

	test("a pin on the point moves the name to the nearest clear spot inside", () => {
		const spot = place([square("a", 40)], [pin(20, 20)]).get("zone:a");
		expect(spot?.side).toBe("inside");
		if (spot) {
			expect(Math.hypot(spot.x - 20, spot.y - 20) * 4).toBeLessThan(60);
			expect(spot.x).toBeGreaterThan(0);
			expect(spot.x).toBeLessThan(40);
		}
	});

	test("a zone full of pins goes unnamed", () => {
		const pins: LabelObstacle[] = [];
		for (let x = 1; x < 40; x += 4) {
			for (let y = 1; y < 40; y += 4) {
				pins.push(pin(x, y));
			}
		}
		expect(place([square("a", 40)], pins).size).toBe(0);
	});

	test("a picked zone is always named, even where it does not fit", () => {
		const placed = place([square("small", 2, true)], [pin(1, 1)]);
		expect(placed.get("zone:small")).toMatchObject({ x: 1, y: 1 });
	});

	test("the bigger of two zones of one rank names first", () => {
		const big = square("big", 40);
		// A small zone in the middle of the big one, named on the same point.
		const small = {
			...square("small", 12),
			rings: [[14, 14, 26, 14, 26, 26, 14, 26]],
			x: 20,
			y: 20,
		};
		const placed = place([small, big]);
		expect(placed.get("zone:big")).toMatchObject({ x: 20, y: 20 });
		expect(placed.get("zone:small")?.side).not.toBe("point");
	});
});
