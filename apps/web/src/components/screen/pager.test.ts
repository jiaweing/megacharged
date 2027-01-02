/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { speedOf } from "@mocodb/ui/lib/drawer-pull";
import { givenWay, pageStep } from "@mocodb/ui/lib/pager";

/* Tabs on a phone that slide with the finger. */
const WIDTH = 374;

describe("where tabs come to rest", () => {
	test("let go slowly, the tab that shows the most of itself opens", () => {
		expect(pageStep(-200, 0, WIDTH)).toBe(1);
		expect(pageStep(200, 0.1, WIDTH)).toBe(-1);
		expect(pageStep(-150, 0, WIDTH)).toBe(0);
	});

	test("a throw opens the next one from anywhere", () => {
		expect(pageStep(-40, -0.8, WIDTH)).toBe(1);
		expect(pageStep(40, 0.8, WIDTH)).toBe(-1);
	});

	test("thrown back, it stays", () => {
		expect(pageStep(-250, 0.8, WIDTH)).toBe(0);
	});

	test("nothing moved, nothing opens", () => {
		expect(pageStep(0, 0.8, WIDTH)).toBe(0);
	});
});

test("past the ends the content gives way a little", () => {
	expect(givenWay(-100, true)).toBe(-100);
	expect(givenWay(-100, false)).toBe(-25);
});

test("a finger that rests before it lets go has no speed", () => {
	const moves = [
		{ at: 300, time: 0 },
		{ at: 200, time: 50 },
		{ at: 100, time: 100 },
	];
	expect(speedOf(moves, 110)).toBe(-2);
	expect(speedOf(moves, 300)).toBe(0);
});
