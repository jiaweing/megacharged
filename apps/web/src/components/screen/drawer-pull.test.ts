/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import {
	CLOSED,
	pullsDrawer,
	restingAt,
	swipeStep,
} from "@mocodb/ui/lib/drawer-pull";

/* A phone's drawer at half the screen and at nearly all of it. */
const HALF = 422;
const FULL = 816;
const heights = [HALF, FULL];

describe("where a pulled drawer comes to rest", () => {
	test("let go slowly, it goes to the nearest height", () => {
		expect(restingAt(500, 0, heights)).toBe(0);
		expect(restingAt(700, 0, heights)).toBe(1);
	});

	test("thrown, it goes one height on", () => {
		expect(restingAt(440, 1, heights)).toBe(1);
		expect(restingAt(800, -1, heights)).toBe(0);
		expect(restingAt(300, -1, [108, 400, 800])).toBe(0);
		expect(restingAt(FULL, 1, heights)).toBe(1);
	});

	test("down from full it stops at half; under half it closes", () => {
		expect(restingAt(HALF, 0, heights)).toBe(0);
		expect(restingAt(HALF - 30, 0, heights)).toBe(0);
		expect(restingAt(HALF - 80, 0, heights)).toBe(CLOSED);
		expect(restingAt(HALF - 20, -1, heights)).toBe(CLOSED);
		expect(restingAt(HALF - 4, -1, heights)).toBe(0);
	});

	test("a short menu has one height and closes the same way", () => {
		expect(restingAt(200, 1, [200])).toBe(0);
		expect(restingAt(120, 0, [200])).toBe(CLOSED);
	});
});

describe("whose touch it is", () => {
	test("outside a list, up and down is the drawer's", () => {
		expect(pullsDrawer(1, -9, { full: false })).toBe(true);
		expect(pullsDrawer(1, 9, { full: true })).toBe(true);
		expect(pullsDrawer(9, 1, { full: false })).toBe(false);
	});

	test("a list scrolls at full height", () => {
		expect(pullsDrawer(0, -9, { full: true, scrolled: 0 })).toBe(false);
		expect(pullsDrawer(0, -9, { full: false, scrolled: 0 })).toBe(true);
	});

	test("a list scrolls from its middle; at its top, down is the drawer's", () => {
		expect(pullsDrawer(0, 9, { full: false, scrolled: 40 })).toBe(false);
		expect(pullsDrawer(0, -9, { full: false, scrolled: 40 })).toBe(false);
		expect(pullsDrawer(0, 9, { full: true, scrolled: 0 })).toBe(true);
	});
});

test("a quick flick sideways is a step, a scroll or a slow drag is not", () => {
	expect(swipeStep(-120, 10, 200)).toBe(1);
	expect(swipeStep(120, 10, 200)).toBe(-1);
	expect(swipeStep(-120, 90, 200)).toBe(0);
	expect(swipeStep(-120, 10, 1200)).toBe(0);
	expect(swipeStep(-40, 0, 100)).toBe(0);
});
