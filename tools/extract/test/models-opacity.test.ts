import { describe, expect, test } from "bun:test";
import { Document, type Material } from "@gltf-transform/core";
import sharp from "sharp";

import type { RgbaImage } from "../src/art/image";
import {
	applyMaterial,
	type ScMaterial,
	TextureMaker,
} from "../src/models/materials";
import { uvScroll } from "../src/models/opacity";

/*
 * See-through parts of the uber shader whose opacity is a texture, alone or
 * times the blue of the vertex colour (opacity.ts). Material values are real
 * 14.4.0 rig values.
 */

/** glsl_fx of time_claw_geo_rig_highres: the Singularity's swirl. */
const SWIRL: ScMaterial = {
	blendMode: 0,
	name: "glsl_fx",
	shader: "uber",
	variables: {
		floats: {
			colorSource: 0,
			emissionSource: 0,
			metalnessSource: 0,
			opacitySource: 2,
			roughnessSource: 0,
			specularitySource: 0,
		},
		floatVectors: {
			diffuse: [0, 0, 0, 1],
			emission: [0, 0, 0, 1],
			uvScrollD: [-0.1, 0.6],
		},
		textures: { opacityTex2D: "sc3d/time_claw_fx.sctx#repeat" },
	},
};

/** Two pixels: opacity 64 and 255 in red, other data beside it. */
const MASK: RgbaImage = {
	data: new Uint8Array([64, 9, 9, 0, 255, 9, 9, 0]),
	height: 1,
	width: 2,
};

/** Applies `sc` to a material whose two vertices have blue 0 and 1. */
async function drawn(
	sc: ScMaterial,
	read: () => RgbaImage = () => MASK
): Promise<{ colours: number[][] | undefined; material: Material }> {
	const doc = new Document();
	doc.createBuffer();
	const material = doc.createMaterial(sc.name);
	const primitive = doc
		.createPrimitive()
		.setMaterial(material)
		.setAttribute(
			"COLOR_0",
			doc
				.createAccessor()
				.setType("VEC4")
				.setArray(new Float32Array([0.2, 0.4, 0, 1, 0.2, 0.4, 1, 0]))
		);
	doc.createMesh().addPrimitive(primitive);
	await applyMaterial(material, sc, new TextureMaker(doc, read));
	const colours = primitive.getAttribute("COLOR_0");
	return {
		colours: colours
			? [0, 1].map((vertex) => colours.getElement(vertex, []))
			: undefined,
		material,
	};
}

const pixels = async (material: Material): Promise<number[]> => [
	...(await sharp(
		material.getBaseColorTexture()?.getImage() ?? new Uint8Array()
	)
		.raw()
		.toBuffer()),
];

describe("soft opacity", () => {
	test("the Singularity's swirl is black, see-through by texture and vertex blue, and slides", async () => {
		const { colours, material } = await drawn(SWIRL);
		expect(material.getAlphaMode()).toBe("BLEND");
		expect(material.getBaseColorFactor()).toEqual([0, 0, 0, 1]);
		expect(await pixels(material)).toEqual([
			255, 255, 255, 64, 255, 255, 255, 255,
		]);
		// White, so glTF does not tint by what is data; blue became the alpha.
		expect(colours).toEqual([
			[1, 1, 1, 0],
			[1, 1, 1, 1],
		]);
		expect(material.getExtras()).toMatchObject({
			softOpacity: true,
			uvScroll: [-0.1, 0.6],
		});
		expect(material.getExtras().vertexTint).toBeUndefined();
	});

	test("without its texture (the Bombs' artist file) the vertex blue still counts", async () => {
		const { colours, material } = await drawn(SWIRL, () => {
			throw new Error("not in the APK");
		});
		expect(material.getBaseColorTexture()).toBeNull();
		expect(material.getAlphaMode()).toBe("BLEND");
		expect(colours?.map((colour) => colour[3])).toEqual([0, 1]);
	});

	test("a plain colour keeps its opacity texture; the vertex colour plays no part", async () => {
		// tanky_self_heal_flame_mat of tanky_self_heal_geo_rig_highres.
		const { colours, material } = await drawn({
			...SWIRL,
			variables: {
				...SWIRL.variables,
				floats: { ...SWIRL.variables?.floats, opacitySource: 1 },
			},
		});
		expect((await pixels(material)).filter((_, i) => i % 4 === 3)).toEqual([
			64, 255,
		]);
		expect(material.getAlphaMode()).toBe("BLEND");
		expect(colours).toBeUndefined();
	});

	test("a plain opacity value is no soft surface", async () => {
		const { material } = await drawn({
			name: "glsl_glass",
			shader: "uber",
			variables: {
				floats: { colorSource: 0, opacity: 0.36, opacitySource: 0 },
				floatVectors: { diffuse: [0.2, 0.7, 1, 1] },
			},
		});
		expect(material.getBaseColorFactor()[3]).toBeCloseTo(0.36, 5);
		expect(material.getExtras().softOpacity).toBeUndefined();
		expect(material.getExtras().uvScroll).toBeUndefined();
	});
});

test("slots that name two slides keep none (the war banners' glass)", () => {
	expect(uvScroll({ uvScrollB: [0.2, 0.1], uvScrollC: [0.3, 0.1] })).toBe(
		undefined
	);
	expect(
		uvScroll({ uvScrollA: [0.3, 1], uvScrollC: [0.3, 1], uvScrollD: [0.3, 1] })
	).toEqual([0.3, 1]);
	expect(uvScroll({ uvScrollA: [0, 0] })).toBeUndefined();
	expect(uvScroll({})).toBeUndefined();
});
