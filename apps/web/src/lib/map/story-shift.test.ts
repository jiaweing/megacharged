/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import type { StageZone } from "./model";
import {
	frameOf,
	partShift,
	STORY_TURNED,
	shiftBounds,
	shiftPoint,
	shiftRing,
	shiftZone,
	turnBox,
	turnBoxes,
} from "./story-shift";

/** A story map 100 by 60 tiles, one area of a 10 by 5 tile map drawn 20 by 10 at 30, 40. */
const frame = { x0: 0, x1: 100, y0: 0, y1: 60 };
const place = { height: 10, width: 20, x: 30, y: 40 };
const size = { height: 5, width: 10 };

describe("the half turn of a story map", () => {
	test("is on: the game shows its campaign turned from the import's frame", () => {
		expect(STORY_TURNED).toBe(true);
	});

	test("unturned, a point is moved to its place and scaled", () => {
		const shift = partShift(place, size, frame, false);
		expect(shiftPoint(shift, { x: 0, y: 0 })).toEqual({ x: 30, y: 40 });
		expect(shiftPoint(shift, { x: 10, y: 5 })).toEqual({ x: 50, y: 50 });
	});

	test("turned, the area's box lands half round the frame and its corners swap", () => {
		const shift = partShift(place, size, frame, true);
		// The box 30..50 by 40..50 turned round 100 by 60 is 50..70 by 10..20.
		expect(shiftPoint(shift, { x: 0, y: 0 })).toEqual({ x: 70, y: 20 });
		expect(shiftPoint(shift, { x: 10, y: 5 })).toEqual({ x: 50, y: 10 });
		expect(turnBox(frame, place)).toEqual({ ...place, x: 50, y: 10 });
	});

	test("the turn is a half turn, not a mirror: left of a point stays left of it seen from the other side", () => {
		const shift = partShift(place, size, frame, true);
		const a = shiftPoint(shift, { x: 2, y: 1 });
		const b = shiftPoint(shift, { x: 8, y: 1 });
		const c = shiftPoint(shift, { x: 2, y: 4 });
		// Both axes flip: the turn of a triangle keeps its winding.
		const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
		expect(cross).toBeGreaterThan(0);
		expect(b.x).toBeLessThan(a.x);
		expect(c.y).toBeLessThan(a.y);
	});

	test("rings turn with their points", () => {
		const shift = partShift(place, size, frame, true);
		expect(shiftRing(shift, [0, 0, 10, 0, 10, 5])).toEqual([
			70, 20, 50, 20, 50, 10,
		]);
	});

	test("bounds stay min first when turned", () => {
		const shift = partShift(place, size, frame, true);
		expect(shiftBounds(shift, [0, 0, 10, 5])).toEqual([50, 10, 70, 20]);
		expect(shiftBounds(shift, [1, 1, 3, 2])).toEqual([64, 16, 68, 18]);
		const plain = partShift(place, size, frame, false);
		expect(shiftBounds(plain, [1, 1, 3, 2])).toEqual([32, 42, 36, 44]);
	});

	test("a zone keeps a positive radius and room when turned", () => {
		const shift = partShift(place, size, frame, true);
		const zone: StageZone = {
			circle: { r: 1, x: 5, y: 2.5 },
			kind: "safeZone",
			rings: [[0, 0, 10, 0, 10, 5]],
			room: 1.5,
		};
		const turned = shiftZone(shift, zone);
		expect(turned.circle).toEqual({ r: 2, x: 60, y: 15 });
		expect(turned.room).toBe(3);
		expect(turned.kind).toBe("safeZone");
		expect(turned.rings[0]).toEqual([70, 20, 50, 20, 50, 10]);
	});

	test("a box turned twice is back where it was, and the frame stays put", () => {
		expect(turnBox(frame, turnBox(frame, place))).toEqual(place);
		const boxes = [place, { height: 20, width: 10, x: 5, y: 5 }];
		const turned = turnBoxes(boxes);
		expect(frameOf(turned)).toEqual(frameOf(boxes));
	});

	test("a campaign's stops turn round their own frame and say so; off, they stay", () => {
		const stops = [
			{ code: 1, height: 10, width: 20, x: 0, y: 0 },
			{ code: 2, height: 10, width: 20, x: 30, y: 40 },
		];
		expect(turnBoxes(stops, true)).toEqual([
			{ code: 1, height: 10, turned: true, width: 20, x: 30, y: 40 },
			{ code: 2, height: 10, turned: true, width: 20, x: 0, y: 0 },
		]);
		expect(turnBoxes(stops, false)).toEqual(stops);
		expect(turnBoxes([], true)).toEqual([]);
	});
});
