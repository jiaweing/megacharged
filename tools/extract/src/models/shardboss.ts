import type { Document, Material } from "@gltf-transform/core";

import { setEmissiveStrength } from "./emission";

/**
 * The game's "shardboss" shader (every chaos variant, the portal variants
 * and the chaos portal boss) as glTF, read from shaders/shardboss.frag.shader
 * of 14.4.0 (SPIR-V, all eight permutations alike). Unlike uber it takes no
 * light and none of the material's colour values; it makes its colour from
 * constants:
 *
 *   rgb = mix(low, high, t²)²        (linear; the frame is gamma encoded later)
 *
 * where t adds up a view term (0 where the surface faces the camera, growing
 * towards the silhouette), on projMode 1 a height term (1 at the ground
 * falling to 0.5 at 2 units up), two samples of projTex2D taken in screen
 * space (sparse dots, mean 0.07 for shardboss_dots) and, under the spec
 * constant color_source_vertex_color, the vertex colour. projMode picks
 * the branch: 1, 2 and 3 switch on the spec constants
 * projected_target_diffuse, _roughness and _emission (declared in that
 * order), each with its own low and high colour and view term; with none of
 * them the shader writes plain white. Near the silhouette the colour
 * turns to a rim colour (yellow to cyan on projMode 1).
 *
 * glTF has no colour by view angle or screen position, so the material
 * keeps the colours the formula gives at two points:
 * - base colour: t at the mean of the view term over a round body seen head
 *   on (the mean of 1 - cos over the disc is 1/3; of 1 - cos², 1/2) plus the
 *   height term of a body above the ground glow (its least, 0.5), without
 *   dots: the colour the shader shows on average; under the viewer's light it
 *   keeps the body's shape readable;
 * - emissive: t where the surface faces the camera (the least t), the
 *   darkest the shader draws anything, light or not.
 * Metallic 0, roughness 1: the shader has no highlight. The dots, the rim and
 * the shading by view angle are not carried.
 */

export const SHARDBOSS_SHADER = "shardboss";

type Rgb = [number, number, number];

interface Target {
	/** t at the mean view term (and least height term). */
	average: number;
	high: Rgb;
	/** t facing the camera (and highest height term). */
	least: number;
	low: Rgb;
}

/** Mean of 1 - cos(view angle) over a sphere's disc. */
const MEAN_FALLOFF = 1 / 3;
/** Mean of 1 - cos² over the disc. */
const MEAN_FALLOFF_SQUARED = 1 / 2;
/** Mean of 1 - cos^2.5 over the disc: 1 - 1 / 2.25. */
const MEAN_FALLOFF_25 = 1 - 1 / 2.25;
/** projMode 1 height term: 1 at the ground, 0.5 from 2 units up. */
const HEIGHT_LEAST = 0.5;

/** The shader's branches by projMode. */
const TARGETS: Partial<Record<number, Target>> = {
	1: {
		average: HEIGHT_LEAST + MEAN_FALLOFF,
		high: [0.55, 0, 0.95],
		least: HEIGHT_LEAST,
		low: [0.02, 0, 0.05],
	},
	2: {
		average: MEAN_FALLOFF_SQUARED,
		high: [0.4, 0.3, 0.85],
		least: 0,
		low: [0, 0, 0.03],
	},
	3: {
		average: MEAN_FALLOFF_25,
		high: [0.85, 0.4, 0.1],
		least: 0,
		low: [0.26, 0.09, 0.01],
	},
};

const WHITE: Rgb = [1, 1, 1];

/** The shader's colour at `t` (linear rgb, may pass 1). */
export function shardbossColor(projMode: number, t: number): Rgb {
	const target = TARGETS[projMode];
	if (!target) {
		return WHITE;
	}
	const blend = t * t;
	return target.low.map((low, i) => {
		const mixed = low + ((target.high[i] as number) - low) * blend;
		return mixed * mixed;
	}) as Rgb;
}

/** Scales a colour down so no channel passes 1, keeping its hue. */
function fitted(rgb: Rgb): { factor: Rgb; peak: number } {
	const peak = Math.max(...rgb);
	return peak > 1
		? { factor: rgb.map((v) => v / peak) as Rgb, peak }
		: { factor: rgb, peak: 1 };
}

export interface ShardbossLook {
	base: Rgb;
	emissive: Rgb;
	/** KHR_materials_emissive_strength when the glow passes 1. */
	strength?: number;
}

/** Base colour and glow of a shardboss material with this projMode. */
export function shardbossLook(projMode: number): ShardbossLook {
	const target = TARGETS[projMode];
	if (!target) {
		return { base: WHITE, emissive: WHITE };
	}
	const glow = fitted(shardbossColor(projMode, target.least));
	return {
		base: fitted(shardbossColor(projMode, target.average)).factor,
		emissive: glow.factor,
		...(glow.peak > 1 ? { strength: glow.peak } : {}),
	};
}

export function applyShardboss(
	doc: Document,
	material: Material,
	floats: Partial<Record<string, number>>
): void {
	const look = shardbossLook(floats.projMode ?? 0);
	material.setBaseColorFactor([...look.base, 1]);
	material.setMetallicFactor(0);
	material.setRoughnessFactor(1);
	material.setEmissiveFactor(look.emissive);
	setEmissiveStrength(doc, material, look.strength);
}
