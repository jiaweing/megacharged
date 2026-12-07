/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import {
	LABEL_HEIGHT_PX,
	type LabelCandidate,
	PIN_CLEAR_PX,
	placeLabels,
} from "./zone-labels";
import { labelWidthPx } from "./zone-render";

/** A square zone of `side` tiles from 0,0, named on its centre. */
const square = (id: string, side: number, must?: boolean): LabelCandidate => ({
	id,
	label: "Fog",
	must,
	rings: [[0, 0, side, 0, side, side, 0, side]],
	room: side / 2,
	x: side / 2,
	y: side / 2,
});

/** Screen distance from a pin to the nearest point of a name's box. */
const gap = (spot: { x: number; y: number }, pin: { x: number; y: number }) => {
	const dx = Math.max(
		Math.abs(spot.x - pin.x) * 4 - labelWidthPx("Fog") / 2,
		0
	);
	const dy = Math.max(Math.abs(spot.y - pin.y) * 4 - LABEL_HEIGHT_PX / 2, 0);
	return Math.hypot(dx, dy);
};

describe("zone names", () => {
	test("a name with nothing on it stays on its point", () => {
		const placed = placeLabels([square("a", 40)], [], 4);
		expect(placed.get("a")).toEqual({ x: 20, y: 20 });
	});

	test("a name too big for its zone is left out", () => {
		expect(placeLabels([square("a", 2)], [], 4).size).toBe(0);
	});

	test("a pin on the point moves the name to the nearest clear spot inside", () => {
		const pin = { x: 20, y: 20 };
		const spot = placeLabels([square("a", 40)], [pin], 4).get("a");
		expect(spot).toBeDefined();
		if (spot) {
			expect(gap(spot, pin)).toBeGreaterThanOrEqual(PIN_CLEAR_PX);
			expect(Math.hypot(spot.x - 20, spot.y - 20) * 4).toBeLessThan(60);
			expect(spot.x).toBeGreaterThan(0);
			expect(spot.x).toBeLessThan(40);
		}
	});

	test("a zone covered with pins leaves its name out", () => {
		const pins: { x: number; y: number }[] = [];
		for (let x = 0; x <= 40; x += 4) {
			for (let y = 0; y <= 40; y += 4) {
				pins.push({ x, y });
			}
		}
		expect(placeLabels([square("a", 40)], pins, 4).size).toBe(0);
	});

	test("a moved name never leaves its zone", () => {
		// 9 tiles at 4 px a tile: room for the name on its point only.
		const placed = placeLabels([square("a", 9)], [{ x: 4.5, y: 4.5 }], 4);
		expect(placed.size).toBe(0);
	});

	test("two names never overlap: the bigger zone keeps its spot", () => {
		const big = square("big", 40);
		const small = { ...square("small", 30), x: 20, y: 20.5 };
		const placed = placeLabels([small, big], [], 4);
		expect(placed.get("big")).toEqual({ x: 20, y: 20 });
		const moved = placed.get("small");
		expect(moved).toBeDefined();
		if (moved) {
			const apartX = Math.abs(moved.x - 20) * 4 >= labelWidthPx("Fog");
			const apartY = Math.abs(moved.y - 20) * 4 >= LABEL_HEIGHT_PX;
			expect(apartX || apartY).toBe(true);
		}
	});

	test("a picked zone is always named, first", () => {
		const pins = [{ x: 1, y: 1 }];
		const picked = { ...square("picked", 2, true), x: 1, y: 1 };
		const placed = placeLabels([square("big", 2), picked], pins, 4);
		expect(placed.get("picked")).toEqual({ x: 1, y: 1 });
		expect(placed.has("big")).toBe(false);
	});
});
