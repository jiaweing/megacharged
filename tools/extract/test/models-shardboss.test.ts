import { expect, test } from "bun:test";

import { shardbossColor, shardbossLook } from "../src/models/shardboss";

/*
 * The chaos and portal variants' "shardboss" shader as glTF colours: the
 * constants of shaders/shardboss.frag.shader (14.4.0) per projMode.
 */

const closeTo = (actual: number[], expected: number[]) => {
	expect(actual).toHaveLength(expected.length);
	for (const [index, value] of expected.entries()) {
		expect(actual[index]).toBeCloseTo(value, 4);
	}
};

test("projMode 1 (the chaos variants) is a violet body over a dark violet glow", () => {
	const look = shardbossLook(1);
	closeTo(look.base, [0.1506, 0, 0.4556]);
	closeTo(look.emissive, [0.0233, 0, 0.0756]);
	expect(look.strength).toBeUndefined();
});

test("projMode 2 (the portal variants) is a deep blue with almost no glow", () => {
	const look = shardbossLook(2);
	closeTo(look.base, [0.01, 0.0056, 0.0552]);
	closeTo(look.emissive, [0, 0, 0.0009]);
});

test("projMode 3 is a warm brown", () => {
	const look = shardbossLook(3);
	closeTo(look.base, [0.1955, 0.0345, 0.0014]);
	closeTo(look.emissive, [0.0676, 0.0081, 0.0001]);
});

test("a projMode the shader has no branch for writes plain white, as the game does", () => {
	expect(shardbossLook(0)).toEqual({ base: [1, 1, 1], emissive: [1, 1, 1] });
	expect(shardbossColor(7, 0.5)).toEqual([1, 1, 1]);
});

test("the shader's colour runs from its low colour to its high colour, squared", () => {
	closeTo(shardbossColor(1, 0), [0.0004, 0, 0.0025]);
	closeTo(shardbossColor(1, 1), [0.3025, 0, 0.9025]);
});
