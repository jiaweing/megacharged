import { expect, test } from "bun:test";
import { type Accessor, Document } from "@gltf-transform/core";

import {
	applyShardboss,
	SHIFT_ATTRIBUTE,
	shardbossColor,
	shardbossLook,
	vertexShift,
} from "../src/models/shardboss";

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

/** One primitive of three vertices with this material and vertex red. */
function primitiveWith(reds: number[] | undefined) {
	const doc = new Document();
	const buffer = doc.createBuffer();
	const material = doc.createMaterial("glsl_portal");
	const primitive = doc
		.createPrimitive()
		.setMaterial(material)
		.setAttribute(
			"POSITION",
			doc
				.createAccessor()
				.setType("VEC3")
				.setArray(new Float32Array(9))
				.setBuffer(buffer)
		);
	if (reds) {
		primitive.setAttribute(
			"COLOR_0",
			doc
				.createAccessor()
				.setType("VEC4")
				.setArray(new Uint8Array(reds.flatMap((red) => [red, 0, 0, 255])))
				.setNormalized(true)
				.setBuffer(buffer)
		);
	}
	doc.createMesh().addPrimitive(primitive);
	return { doc, material, primitive };
}

const elements = (accessor: Accessor | null) =>
	Array.from({ length: accessor?.getCount() ?? 0 }, (_, i) =>
		accessor?.getElement(i, [])
	);

test("the vertex colour adds (red - 0.5) * 1.5 to t", () => {
	expect(vertexShift(0)).toBeCloseTo(-0.75, 6);
	expect(vertexShift(0.5)).toBe(0);
	expect(vertexShift(1)).toBeCloseTo(0.75, 6);
});

test("with the vertex colour as source (the chaos portal boss's cape), each vertex gets the shader's colour, not a red tint", () => {
	const { doc, material, primitive } = primitiveWith([0, 128, 255]);
	applyShardboss(doc, material, { colorSource: 2, projMode: 2 });
	expect(material.getBaseColorFactor()).toEqual([1, 1, 1, 1]);
	const [dark, middle, bright] = elements(primitive.getAttribute("COLOR_0"));
	/* red 0: t = 0.5 - 0.75; nearly black. */
	closeTo(dark ?? [], [0.000_63, 0.000_35, 0.0066, 1]);
	/* red 0.5: the plain projMode 2 colour. */
	closeTo(middle ?? [], [0.0102, 0.0058, 0.0564, 1]);
	/* red 1: t = 1.25, past the high colour, scaled to fit. */
	closeTo(bright ?? [], [0.2272, 0.1278, 1, 1]);
	/* Some vertex reaches t = 0 facing the camera: the darkest glow. */
	closeTo(material.getEmissiveFactor(), [0, 0, 0.0009]);
});

test("with the vertex colour as source but no vertex colour, the material keeps the plain look", () => {
	const { doc, material, primitive } = primitiveWith(undefined);
	applyShardboss(doc, material, { colorSource: 2, projMode: 2 });
	closeTo(material.getBaseColorFactor(), [0.01, 0.0056, 0.0552, 1]);
	expect(primitive.getAttribute("COLOR_0")).toBeNull();
});

test("with another source a vertex colour is dropped, since the shader never tints by it", () => {
	const { doc, material, primitive } = primitiveWith([255, 255, 255]);
	applyShardboss(doc, material, { colorSource: 0, projMode: 1 });
	expect(primitive.getAttribute("COLOR_0")).toBeNull();
	closeTo(material.getBaseColorFactor(), [0.1506, 0, 0.4556, 1]);
});

test("the material names its projMode so the site can draw the shader live", () => {
	const { doc, material } = primitiveWith(undefined);
	applyShardboss(doc, material, { colorSource: 0, projMode: 1 });
	expect(material.getExtras()).toEqual({
		shardboss: { projMode: 1, vertexShift: false },
	});
});

test("with the vertex colour as source each vertex keeps its shift for the live shader", () => {
	const { doc, material, primitive } = primitiveWith([0, 128, 255]);
	applyShardboss(doc, material, { colorSource: 2, projMode: 2 });
	expect(material.getExtras()).toEqual({
		shardboss: { projMode: 2, vertexShift: true },
	});
	const shifts = primitive.getAttribute(SHIFT_ATTRIBUTE)?.getArray();
	expect(shifts).toHaveLength(3);
	expect(shifts?.[0]).toBeCloseTo(-0.75, 4);
	expect(shifts?.[2]).toBeCloseTo(0.75, 4);
});
