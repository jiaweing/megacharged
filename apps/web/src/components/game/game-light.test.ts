/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { Vector3 } from "three";

import { bounceHarmonics, bounceLight, TO_KEY } from "./game-light";

/** Surfaces facing from straight up to straight down. */
const FACINGS = [1, 0.5, 0, -0.5, -1].map(
	(up) => new Vector3(Math.sqrt(1 - up * up), up, 0)
);

describe("game light", () => {
	test("the key light comes from the upper left of the camera, side on", () => {
		expect(TO_KEY.length()).toBeCloseTo(1, 5);
		expect(TO_KEY.x).toBeLessThan(-0.7);
		expect(TO_KEY.y).toBeGreaterThan(0.6);
		expect(Math.abs(TO_KEY.z)).toBeLessThan(0.1);
	});

	test("the probe keeps the bounce light within a few hundredths", () => {
		const harmonics = bounceHarmonics(1);
		for (const normal of FACINGS) {
			const drawn = harmonics.getAt(normal, new Vector3());
			const wanted = bounceLight(normal.y);
			expect(Math.abs(drawn.x - wanted.r)).toBeLessThan(0.04);
			expect(Math.abs(drawn.y - wanted.g)).toBeLessThan(0.04);
			expect(Math.abs(drawn.z - wanted.b)).toBeLessThan(0.04);
		}
	});

	test("the probe turns with neither the camera nor the model", () => {
		const harmonics = bounceHarmonics(1);
		const front = harmonics.getAt(new Vector3(0, 0, 1), new Vector3());
		const side = harmonics.getAt(new Vector3(1, 0, 0), new Vector3());
		expect(front.distanceTo(side)).toBeLessThan(1e-6);
	});

	test("the bounce light is sky above, mid at the side and ground below", () => {
		const above = bounceLight(1);
		const side = bounceLight(0);
		const below = bounceLight(-1);
		// lz_bestiary_seen: a lilac sky, a violet mid and a deep purple ground.
		expect(above.b).toBeGreaterThan(above.r);
		expect(below.g).toBeLessThan(side.g);
		expect(below.g).toBeLessThan(above.g);
	});
});
