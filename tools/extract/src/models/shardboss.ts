import {
	type Document,
	type Material,
	type Primitive,
	PropertyType,
} from "@gltf-transform/core";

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
 * constant color_source_vertex_color (colorSource 2), (red - 0.5) * 1.5 of
 * the vertex colour: there the vertex colour is data, never a tint, and
 * its red runs from 0 to 1 to shade the part from dark to bright (the
 * cape of the chaos portal boss). projMode picks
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
 * With the vertex colour as source, glTF would multiply the base colour by
 * it, so each vertex's colour is baked instead: COLOR_0 becomes the formula's
 * colour at the mean t plus that vertex's shift, the base colour is white,
 * and the glow is the darkest colour any vertex reaches facing the camera.
 * With another source the vertex colour is dropped.
 * Metallic 0, roughness 1: the shader has no highlight. Those colours are
 * what a plain glTF viewer shows. The site draws the shader itself
 * (apps/web/src/components/game/chaos-skin.ts): each material carries
 * `extras.shardboss` with its projMode, and a material whose vertex colour
 * is the source keeps each vertex's shift of t in the attribute `_SHIFT`.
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

/** A look with this base colour and the shader's colour at `glowT` as glow. */
function lookWith(base: Rgb, projMode: number, glowT: number): ShardbossLook {
	const glow = fitted(shardbossColor(projMode, glowT));
	return {
		base,
		emissive: glow.factor,
		...(glow.peak > 1 ? { strength: glow.peak } : {}),
	};
}

/** Base colour and glow of a shardboss material with this projMode. */
export function shardbossLook(projMode: number): ShardbossLook {
	const target = TARGETS[projMode];
	if (!target) {
		return { base: WHITE, emissive: WHITE };
	}
	const base = fitted(shardbossColor(projMode, target.average)).factor;
	return lookWith(base, projMode, target.least);
}

/** colorSource 2, the vertex colour (0 is the value, 1 the texture). */
const VERTEX_SOURCE = 2;
/** Each vertex's shift of t, for a renderer that draws the shader itself. */
export const SHIFT_ATTRIBUTE = "_SHIFT";
const VERTEX_CENTRE = 0.5;
const VERTEX_SCALE = 1.5;

/** The t a vertex colour adds under color_source_vertex_color. */
export function vertexShift(red: number): number {
	return (red - VERTEX_CENTRE) * VERTEX_SCALE;
}

/**
 * The t nearest 0 in [from, to]: the colour grows with t², and every high
 * colour lies above its low colour, so that t is the darkest.
 */
function darkestT(from: number, to: number): number {
	if (from <= 0 && to >= 0) {
		return 0;
	}
	return Math.abs(from) < Math.abs(to) ? from : to;
}

export function primitivesOf(material: Material): Primitive[] {
	return material
		.listParents()
		.filter((parent) => parent.propertyType === PropertyType.PRIMITIVE)
		.map((parent) => parent as Primitive);
}

/**
 * Bakes the shader's colour at `average` plus each vertex's shift into
 * COLOR_0 of the material's primitives (one without a vertex colour gets
 * no shift); returns the least and most shift, or undefined when no
 * primitive has a vertex colour.
 */
function bakeVertexColours(
	doc: Document,
	material: Material,
	projMode: number,
	average: number
): [number, number] | undefined {
	const primitives = primitivesOf(material);
	if (!primitives.some((primitive) => primitive.getAttribute("COLOR_0"))) {
		return;
	}
	let least = Number.POSITIVE_INFINITY;
	let most = Number.NEGATIVE_INFINITY;
	const element: number[] = [];
	for (const primitive of primitives) {
		const color = primitive.getAttribute("COLOR_0");
		const position = primitive.getAttribute("POSITION");
		const buffer = (color ?? position)?.getBuffer() ?? null;
		const count = color?.getCount() ?? position?.getCount() ?? 0;
		const baked = new Float32Array(count * 4);
		const shifts = new Float32Array(count);
		for (let i = 0; i < count; i += 1) {
			const shift = vertexShift(
				color
					? (color.getElement(i, element)[0] ?? VERTEX_CENTRE)
					: VERTEX_CENTRE
			);
			shifts[i] = shift;
			least = Math.min(least, shift);
			most = Math.max(most, shift);
			const rgb = fitted(shardbossColor(projMode, average + shift)).factor;
			baked.set([...rgb, 1], i * 4);
		}
		primitive.setAttribute(
			"COLOR_0",
			doc.createAccessor().setType("VEC4").setArray(baked).setBuffer(buffer)
		);
		primitive.setAttribute(
			SHIFT_ATTRIBUTE,
			doc.createAccessor().setType("SCALAR").setArray(shifts).setBuffer(buffer)
		);
	}
	return least <= most ? [least, most] : undefined;
}

/** The look, baking the vertex colours first when they are the source. */
function materialLook(
	doc: Document,
	material: Material,
	floats: Partial<Record<string, number>>
): ShardbossLook & { shifted?: boolean } {
	const projMode = floats.projMode ?? 0;
	const target = TARGETS[projMode];
	if (!target || floats.colorSource !== VERTEX_SOURCE) {
		/* The shader never tints by the vertex colour; glTF would. */
		for (const primitive of primitivesOf(material)) {
			primitive.setAttribute("COLOR_0", null);
		}
		return shardbossLook(projMode);
	}
	const shifts = bakeVertexColours(doc, material, projMode, target.average);
	if (!shifts) {
		return shardbossLook(projMode);
	}
	const [least, most] = shifts;
	/* Every baked vertex has a colour; the base colour must not tint it. */
	return {
		...lookWith(
			WHITE,
			projMode,
			darkestT(target.least + least, target.least + most)
		),
		shifted: true,
	};
}

/**
 * What a renderer needs to draw the shader itself (glTF material extras):
 * the branch, and whether each vertex carries its shift of t in `_SHIFT`.
 */
export interface ShardbossExtras {
	projMode: number;
	vertexShift: boolean;
}

export function applyShardboss(
	doc: Document,
	material: Material,
	floats: Partial<Record<string, number>>
): void {
	const look = materialLook(doc, material, floats);
	const shardboss: ShardbossExtras = {
		projMode: floats.projMode ?? 0,
		vertexShift: look.shifted === true,
	};
	material.setExtras({ ...material.getExtras(), shardboss });
	material.setBaseColorFactor([...look.base, 1]);
	material.setMetallicFactor(0);
	material.setRoughnessFactor(1);
	material.setEmissiveFactor(look.emissive);
	setEmissiveStrength(doc, material, look.strength);
}
