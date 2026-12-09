import { describe, expect, test } from "bun:test";

import { gameEmission } from "../src/models/emission";

/*
 * The glow rules of the game's uber fragment shader (emission.ts), on real
 * 14.4.0 material values. c80b365 had no such rules: it ignored the scale of
 * a value glow and cut every scale above 1 to 1.
 */

describe("glow (emission) as the game's shader adds it", () => {
	test("texture glow at the material's scale; a scale above 1 becomes emissive strength", () => {
		expect(gameEmission({ emissionSource: 1 }, {}, true)).toEqual({
			factor: [1, 1, 1],
			texture: true,
		});
		expect(
			gameEmission({ emissionScale: 0.493_014, emissionSource: 1 }, {}, true)
		).toEqual({
			factor: [0.493_014, 0.493_014, 0.493_014],
			texture: true,
		});
		// dragonling_bosscharger glsl_body1
		expect(
			gameEmission({ emissionScale: 1.33, emissionSource: 1 }, {}, true)
		).toEqual({
			factor: [1, 1, 1],
			strength: 1.33,
			texture: true,
		});
	});

	test("a scale of 0 switches the glow off, also for a lit value (the walking prison's cook pot)", () => {
		expect(
			gameEmission({ emissionScale: 0, emissionSource: 1 }, {}, true).factor
		).toEqual([0, 0, 0]);
		expect(
			gameEmission(
				{ emissionScale: 0, emissionSource: 0 },
				{ emission: [1, 1, 1, 1] },
				false
			).factor
		).toEqual([0, 0, 0]);
	});

	test("a value glow is its colour times the scale; a source the shader lacks gives none", () => {
		expect(
			gameEmission(
				{ emissionSource: 0 },
				{ emission: [0.503_546, 0, 0.432_064, 1] },
				false
			)
		).toEqual({
			factor: [0.503_546, 0, 0.432_064],
			texture: false,
		});
		// dragonling_spiritboss glsl_mask: emissionSource 2, scale 1.86
		expect(
			gameEmission({ emissionScale: 1.86, emissionSource: 2 }, {}, false).factor
		).toEqual([0, 0, 0]);
		expect(gameEmission({ emissionSource: 1 }, {}, false).factor).toEqual([
			0, 0, 0,
		]);
	});
});
