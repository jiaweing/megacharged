/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { Box3, PerspectiveCamera, Vector3 } from "three";

import { fitTurns, type StagedModel, turnDistance } from "./model-stage";

/** A model four times as long (x) as it is tall and deep, as its outline. */
function longModel(): StagedModel {
	const box = new Box3(new Vector3(-2, -0.5, -0.5), new Vector3(2, 0.5, 0.5));
	const points: Vector3[] = [];
	for (const x of [-2, 2]) {
		for (const y of [-0.5, 0.5]) {
			for (const z of [-0.5, 0.5]) {
				points.push(new Vector3(x, y, z));
			}
		}
	}
	return {
		box,
		camera: new PerspectiveCamera(),
		center: new Vector3(),
		distance: 7,
		points,
	} as unknown as StagedModel;
}

describe("viewer framing", () => {
	test("a long model is framed closer end on than side on", () => {
		const fits = fitTurns(longModel(), 4 / 3);
		const sideOn = fits[0] ?? 0;
		const endOn = fits[fits.length / 4] ?? 0;
		expect(fits.length).toBe(24);
		expect(endOn).toBeLessThan(sideOn * 0.75);
	});

	test("a square view keeps the still's one distance at every turn", () => {
		const fits = fitTurns(longModel(), 1);
		expect(fits).toEqual([7]);
		expect(turnDistance(fits, 2.5)).toBe(7);
	});

	test("between two fitted turns the distance is in between", () => {
		const fits = [10, 20, 30, 40];
		expect(turnDistance(fits, 0)).toBe(10);
		expect(turnDistance(fits, Math.PI / 4)).toBeCloseTo(15, 9);
		expect(turnDistance(fits, -Math.PI / 4)).toBeCloseTo(25, 9);
		expect(turnDistance(fits, 2 * Math.PI)).toBeCloseTo(10, 9);
	});
});
