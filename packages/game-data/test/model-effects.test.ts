import { describe, expect, test } from "bun:test";

import {
	curveAt,
	EFFECTS_VERSION,
	type EffectSheet,
	type Emitter,
	emitterProblem,
	readEmitters,
	readPictures,
} from "../src/model-effects";

/* Made-up effects; nothing here comes from the game. */

const STILL: EffectSheet = {
	columns: 1,
	frames: 1,
	height: 8,
	webp: "AAAA",
	width: 8,
};
const MOVING: EffectSheet = { ...STILL, columns: 2, frames: 4 };
const SHEETS = [STILL, MOVING];

const SPARK: Emitter = {
	alpha: [
		[0, 0],
		[0.5, 1],
		[1, 0],
	],
	blend: "additive",
	color: [1, 0.5, 0],
	follow: true,
	lifetime: [0.5, 1],
	rate: 10,
	sheet: 0,
	size: [[0, 0.2]],
};

describe("emitters", () => {
	test("a whole emitter has no problem", () => {
		expect(emitterProblem(SPARK, SHEETS)).toBeUndefined();
		expect(
			emitterProblem(
				{
					...SPARK,
					fps: 24,
					offset: [
						[-1, 1],
						[0, 0],
						[0, 2],
					],
					sheet: 1,
					velocity: [
						[0, 0],
						[0, 0],
						[1, 2],
					],
				},
				SHEETS
			)
		).toBeUndefined();
	});

	test("the wrong field is named", () => {
		const wrong: [string, Record<string, unknown>][] = [
			["alpha", { alpha: [[0, 2]] }],
			[
				"alpha",
				{
					alpha: [
						[1, 0],
						[0, 1],
					],
				},
			],
			["blend", { blend: 2 }],
			["color", { color: [1, 1] }],
			["follow", { follow: undefined }],
			["fps", { sheet: 1 }],
			["lifetime", { lifetime: [0, 1] }],
			["lifetime", { lifetime: [2, 1] }],
			["offset", { offset: [[0, 1]] }],
			["rate", { rate: Number.NaN }],
			["rate", { rate: 0 }],
			["sheet", { sheet: 2 }],
			["size", { size: [] }],
			["velocity", { velocity: 3 }],
		];
		for (const [field, change] of wrong) {
			expect(emitterProblem({ ...SPARK, ...change }, SHEETS)).toBe(field);
		}
		expect(emitterProblem(null, SHEETS)).toBe("emitter");
	});

	test("a node keeps its whole emitters only", () => {
		expect(
			readEmitters({ emitters: [SPARK, { ...SPARK, rate: -1 }, 7] }, SHEETS)
		).toEqual([SPARK]);
		expect(readEmitters(undefined, SHEETS)).toEqual([]);
	});
});

describe("pictures", () => {
	test("whole sheets are read, anything else is not", () => {
		const pictures = { sheets: SHEETS, version: EFFECTS_VERSION };
		expect(readPictures(pictures)).toEqual({
			sheets: SHEETS,
			version: EFFECTS_VERSION,
		});
		expect(readPictures(undefined)).toBeUndefined();
		expect(readPictures({ ...pictures, version: 2 })).toBeUndefined();
		expect(readPictures({ ...pictures, sheets: [] })).toBeUndefined();
		expect(
			readPictures({ ...pictures, sheets: [{ ...STILL, webp: "<svg>" }] })
		).toBeUndefined();
		expect(
			readPictures({ ...pictures, sheets: [{ ...STILL, frames: 0 }] })
		).toBeUndefined();
	});
});

test("a curve runs in straight lines and holds its ends", () => {
	expect(curveAt(SPARK.alpha, 0)).toBe(0);
	expect(curveAt(SPARK.alpha, 0.25)).toBeCloseTo(0.5, 9);
	expect(curveAt(SPARK.alpha, 0.5)).toBe(1);
	expect(curveAt(SPARK.alpha, 1)).toBe(0);
	expect(curveAt(SPARK.size, 0.7)).toBe(0.2);
	expect(
		curveAt(
			[
				[0.4, 3],
				[0.6, 5],
			],
			0.1
		)
	).toBe(3);
});
