import { describe, expect, test } from "bun:test";
import { Document, type Material } from "@gltf-transform/core";

import {
	checkColour,
	colourlessError,
	colourlessParts,
} from "../src/models/colour-check";
import { applyShardboss } from "../src/models/shardboss";

/* One mesh with one triangle per material, as the models step writes them. */
function modelOf(
	makeMaterials: (doc: Document) => (Material | null)[],
	vertexColour = false
): Document {
	const doc = new Document();
	const buffer = doc.createBuffer();
	const mesh = doc.createMesh("body");
	const accessor = (type: "VEC3" | "VEC4", values: number[]) =>
		doc
			.createAccessor()
			.setType(type)
			.setArray(new Float32Array(values))
			.setBuffer(buffer);
	for (const material of makeMaterials(doc)) {
		const primitive = doc
			.createPrimitive()
			.setAttribute("POSITION", accessor("VEC3", [0, 0, 0, 1, 0, 0, 0, 1, 0]))
			.setMaterial(material);
		if (vertexColour) {
			primitive.setAttribute(
				"COLOR_0",
				accessor("VEC4", new Array<number>(12).fill(0.5))
			);
		}
		mesh.addPrimitive(primitive);
	}
	doc.createScene().addChild(doc.createNode().setMesh(mesh));
	return doc;
}

describe("colour check", () => {
	test("a part with no texture, no base colour factor and no COLOR_0 would draw white", () => {
		const plain = modelOf((doc) => [doc.createMaterial("glsl_main")]);
		expect(colourlessParts(plain)).toEqual(["glsl_main"]);
		expect(colourlessParts(modelOf(() => [null]))).toEqual(["(no material)"]);
	});

	test("the white body of a model with coloured parts is still found", () => {
		const model = modelOf((doc) => [
			doc.createMaterial("slime").setBaseColorFactor([0.2, 0.8, 0.3, 1]),
			doc.createMaterial("glsl_main"),
		]);
		expect(checkColour(model)).toEqual({
			allWhite: false,
			colourless: ["glsl_main"],
		});
	});

	test("only a model whose every part is white fails", () => {
		const model = modelOf((doc) => [
			doc.createMaterial("glsl_main"),
			doc.createMaterial("glsl_eyes"),
			null,
		]);
		expect(checkColour(model)).toEqual({
			allWhite: true,
			colourless: ["glsl_main", "glsl_eyes", "(no material)"],
		});
		expect(checkColour(modelOf(() => []))).toEqual({
			allWhite: false,
			colourless: [],
		});
		expect(colourlessError(["glsl_main"])).toBe(
			"no base colour texture, no base colour factor and no COLOR_0 on any part (glsl_main): it would draw pure white"
		);
	});

	test("a base colour texture, a base colour factor or COLOR_0 each give a part its colour", () => {
		const model = modelOf((doc) => [
			doc
				.createMaterial("textured")
				.setBaseColorTexture(doc.createTexture("diffuse")),
			doc.createMaterial("tinted").setBaseColorFactor([1, 1, 0.9, 1]),
		]);
		expect(colourlessParts(model)).toEqual([]);
		expect(colourlessParts(modelOf(() => [null], true))).toEqual([]);
	});

	test("a chaos variant's shardboss material has its colour", () => {
		const model = modelOf((doc) => {
			const material = doc.createMaterial("glsl_main");
			applyShardboss(doc, material, { projMode: 1 });
			return [material];
		});
		expect(colourlessParts(model)).toEqual([]);
	});
});
