/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import type { Stage, StageZone } from "./model";
import {
	flipBox,
	flipBoxes,
	flipStage,
	frameOf,
	MAP_FLIPPED,
	mapFlipClass,
	partShift,
	shiftBounds,
	shiftPoint,
	shiftRing,
	shiftZone,
} from "./story-shift";

/** A story map 100 by 60 tiles, one area of a 10 by 5 tile map drawn 20 by 10 at 30, 40. */
const frame = { x0: 0, x1: 100, y0: 0, y1: 60 };
const place = { height: 10, width: 20, x: 30, y: 40 };
const size = { height: 5, width: 10 };

describe("the top to bottom flip of the maps", () => {
	test("is on: the game shows its maps flipped from the import's frame", () => {
		expect(MAP_FLIPPED).toBe(true);
		expect(mapFlipClass()).toBe("-scale-y-100");
		expect(mapFlipClass(false)).toBeUndefined();
	});

	test("unflipped, a point is moved to its place and scaled", () => {
		const shift = partShift(place, size, frame, false);
		expect(shiftPoint(shift, { x: 0, y: 0 })).toEqual({ x: 30, y: 40 });
		expect(shiftPoint(shift, { x: 10, y: 5 })).toEqual({ x: 50, y: 50 });
	});

	test("flipped, the area's box keeps its left edge, lands at the opposite height, and its top and bottom swap", () => {
		const shift = partShift(place, size, frame, true);
		// The box 30..50 by 40..50 flipped in 100 by 60 is 30..50 by 10..20.
		expect(shiftPoint(shift, { x: 0, y: 0 })).toEqual({ x: 30, y: 20 });
		expect(shiftPoint(shift, { x: 10, y: 5 })).toEqual({ x: 50, y: 10 });
		expect(flipBox(frame, place)).toEqual({ ...place, y: 10 });
	});

	test("the flip is a mirror: left stays left, up becomes down", () => {
		const shift = partShift(place, size, frame, true);
		const a = shiftPoint(shift, { x: 2, y: 1 });
		const b = shiftPoint(shift, { x: 8, y: 1 });
		const c = shiftPoint(shift, { x: 2, y: 4 });
		expect(b.x).toBeGreaterThan(a.x);
		expect(c.y).toBeLessThan(a.y);
	});

	test("rings flip with their points", () => {
		const shift = partShift(place, size, frame, true);
		expect(shiftRing(shift, [0, 0, 10, 0, 10, 5])).toEqual([
			30, 20, 50, 20, 50, 10,
		]);
	});

	test("bounds stay min first when flipped", () => {
		const shift = partShift(place, size, frame, true);
		expect(shiftBounds(shift, [0, 0, 10, 5])).toEqual([30, 10, 50, 20]);
		expect(shiftBounds(shift, [1, 1, 3, 2])).toEqual([32, 16, 36, 18]);
		const plain = partShift(place, size, frame, false);
		expect(shiftBounds(plain, [1, 1, 3, 2])).toEqual([32, 42, 36, 44]);
	});

	test("a zone keeps a positive radius and room when flipped", () => {
		const shift = partShift(place, size, frame, true);
		const zone: StageZone = {
			circle: { r: 1, x: 5, y: 2.5 },
			kind: "safeZone",
			rings: [[0, 0, 10, 0, 10, 5]],
			room: 1.5,
		};
		const flipped = shiftZone(shift, zone);
		expect(flipped.circle).toEqual({ r: 2, x: 40, y: 15 });
		expect(flipped.room).toBe(3);
		expect(flipped.kind).toBe("safeZone");
		expect(flipped.rings[0]).toEqual([30, 20, 50, 20, 50, 10]);
	});

	test("a box flipped twice is back where it was, and the frame stays put", () => {
		expect(flipBox(frame, flipBox(frame, place))).toEqual(place);
		const boxes = [place, { height: 20, width: 10, x: 5, y: 5 }];
		const flipped = flipBoxes(boxes);
		expect(frameOf(flipped)).toEqual(frameOf(boxes));
	});

	test("a campaign's stops flip in their own frame and say so; off, they stay", () => {
		const stops = [
			{ code: 1, height: 10, width: 20, x: 0, y: 0 },
			{ code: 2, height: 10, width: 20, x: 30, y: 40 },
		];
		expect(flipBoxes(stops, true)).toEqual([
			{ code: 1, flipped: true, height: 10, width: 20, x: 0, y: 40 },
			{ code: 2, flipped: true, height: 10, width: 20, x: 30, y: 0 },
		]);
		expect(flipBoxes(stops, false)).toEqual(stops);
		expect(flipBoxes([], true)).toEqual([]);
	});

	test("an area's own map flips in place: markers, patches and zones, with its ground marked", () => {
		const stage = {
			ground: { maskUrl: "mask.png" },
			height: 50,
			markers: [
				{ bounds: [2, 4, 6, 10], cat: "monster", f: 0, g: "m", id: "a", label: "A", x: 3, y: 5 },
			],
			width: 40,
			zones: [{ kind: "safeZone", rings: [[0, 0, 10, 0, 10, 20]], room: 2 }],
		} as unknown as Stage;
		const flipped = flipStage(stage);
		expect(flipped.ground).toEqual({ flipped: true, maskUrl: "mask.png" });
		expect(flipped.markers[0]).toMatchObject({ bounds: [2, 40, 6, 46], x: 3, y: 45 });
		expect(flipped.zones[0]?.rings[0]).toEqual([0, 50, 10, 50, 10, 30]);
		expect(flipped.zones[0]?.room).toBe(2);
		expect(flipStage(stage, false)).toBe(stage);
		// Flipped twice, the data is back where it was.
		expect(flipStage({ ...flipped, ground: stage.ground }).markers).toEqual(stage.markers);
	});
});
