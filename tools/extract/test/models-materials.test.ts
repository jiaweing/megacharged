import { describe, expect, test } from "bun:test";
import { NodeIO } from "@gltf-transform/core";
import {
	ALL_EXTENSIONS,
	type EmissiveStrength,
} from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import sharp from "sharp";

import type { RgbaImage } from "../src/art/image";
import { convertModel, type MaterialOverride } from "../src/models/convert";
import { gameEmission } from "../src/models/emission";
import type { ScMaterial } from "../src/models/materials";

/*
 * Glow and plain colours (causes C and D of the model colours work), and the
 * base colour going to the material the prefab names (cause B) through the
 * whole conversion. The material values are real 14.4.0 rig values; the rig
 * is a three triangle stand-in with the game's material layout, so the test
 * needs no decoder.
 */

/**
 * Real SC_shader materials of 14.4.0 rigs (texture names shortened, the
 * "booleans" and "constants" the step does not read left out): glsl_weapon
 * and glsl_body of dragonling_dungeonbossmelee_guardian_rig_highres,
 * glsl_slimeFront of beetle_spiritboss_chaos_rig_highres.
 */
const REAL_MATERIALS: ScMaterial[] = [
	{
		name: "glsl_weapon",
		shader: "uber",
		variables: {
			floats: {
				colorSource: 1,
				emissionSource: 0,
				metalnessSource: 1,
				opacitySource: 0,
				roughnessSource: 1,
				specularitySource: 1,
			},
			floatVectors: { emission: [0, 0, 0, 1] },
			textures: {
				diffuseTex2D: "sc3d/weapon_basecolor.sctx#repeat",
				utilTex2D: "sc3d/weapon_mrs.sctx#repeat",
			},
		},
	},
	{
		name: "glsl_slimeFront",
		shader: "uber",
		variables: {
			floats: {
				colorSource: 0,
				emissionSource: 0,
				metalnessSource: 0,
				opacity: 0.233_333,
				opacitySource: 0,
				roughness: 0.381_481,
				roughnessSource: 0,
			},
			floatVectors: {
				diffuse: [0.116_538, 0.021, 0.184_211, 1],
				emission: [0, 0, 0, 1],
			},
		},
	},
	{
		name: "glsl_body",
		shader: "uber",
		variables: {
			floats: {
				colorSource: 1,
				emissionSource: 1,
				metalnessSource: 1,
				opacitySource: 0,
				roughnessSource: 1,
				specularitySource: 1,
			},
			textures: {
				diffuseTex2D: "sc3d/body_basecolor.sctx#repeat",
				emissionTex2D: "sc3d/body_emission.sctx#repeat",
				utilTex2D: "sc3d/body_mrs.sctx#repeat",
			},
		},
	},
];

const SIDE = 16;
/** Top half one colour, bottom half black (prune folds a one colour texture into the factor). */
const halves = (r: number, g: number, b: number): RgbaImage => ({
	data: new Uint8Array(
		Array.from({ length: SIDE * SIDE }, (_, pixel) =>
			pixel < (SIDE * SIDE) / 2 ? [r, g, b, 255] : [0, 0, 0, 255]
		).flat()
	),
	height: SIDE,
	width: SIDE,
});
const GREY = halves(128, 128, 128);
const TINTED = halves(30, 120, 220);
/** WebP is lossy; a channel within this of the source is the same picture. */
const WEBP_SLACK = 12;

/** A glb with one triangle per material, in the decoder's layout. */
function standInRig(materials: ScMaterial[]): Uint8Array {
	const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
	const uvs = new Float32Array([0, 0, 1, 0, 0, 1]);
	const bin = new Uint8Array(positions.byteLength + uvs.byteLength);
	bin.set(new Uint8Array(positions.buffer), 0);
	bin.set(new Uint8Array(uvs.buffer), positions.byteLength);
	const json = {
		accessors: [
			{
				bufferView: 0,
				componentType: 5126,
				count: 3,
				max: [1, 1, 0],
				min: [0, 0, 0],
				type: "VEC3",
			},
			{ bufferView: 1, componentType: 5126, count: 3, type: "VEC2" },
		],
		asset: { version: "2.0" },
		buffers: [{ byteLength: bin.byteLength }],
		bufferViews: [
			{ buffer: 0, byteLength: positions.byteLength, byteOffset: 0 },
			{
				buffer: 0,
				byteLength: uvs.byteLength,
				byteOffset: positions.byteLength,
			},
		],
		materials,
		meshes: materials.map((_, material) => ({
			primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, material }],
		})),
		nodes: materials.map((_, mesh) => ({ mesh })),
		scene: 0,
		scenes: [{ nodes: materials.map((_, i) => i) }],
	};
	let text = JSON.stringify(json);
	text += " ".repeat((4 - (text.length % 4)) % 4);
	const jsonBytes = new TextEncoder().encode(text);
	const out = new Uint8Array(12 + 8 + jsonBytes.length + 8 + bin.length);
	const view = new DataView(out.buffer);
	view.setUint32(0, 0x46_54_6c_67, true);
	view.setUint32(4, 2, true);
	view.setUint32(8, out.length, true);
	view.setUint32(12, jsonBytes.length, true);
	view.setUint32(16, 0x4e_4f_53_4a, true);
	out.set(jsonBytes, 20);
	view.setUint32(20 + jsonBytes.length, bin.length, true);
	view.setUint32(24 + jsonBytes.length, 0x00_4e_49_42, true);
	out.set(bin, 28 + jsonBytes.length);
	return out;
}

async function convertStandIn(
	overrides: MaterialOverride[],
	materials = REAL_MATERIALS
) {
	const converted = await convertModel({
		overrides,
		readTexture: () => GREY,
		rig: standInRig(materials),
	});
	await MeshoptDecoder.ready;
	const doc = await new NodeIO()
		.registerExtensions(ALL_EXTENSIONS)
		.registerDependencies({ "meshopt.decoder": MeshoptDecoder })
		.readBinary(converted.bytes);
	const byName = new Map(
		doc
			.getRoot()
			.listMaterials()
			.map((m) => [m.getName(), m])
	);
	/** Whether the texture's top left pixel is near `rgb`. */
	const near = async (image: Uint8Array | null | undefined, rgb: number[]) => {
		if (!image) {
			return false;
		}
		const { data } = await sharp(image)
			.raw()
			.toBuffer({ resolveWithObject: true });
		return rgb.every(
			(value, i) => Math.abs((data[i] as number) - value) <= WEBP_SLACK
		);
	};
	return { byName, converted, near };
}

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

describe("conversion", () => {
	test("the prefab's graph output goes to the material it names; the weapon keeps its own", async () => {
		const { byName, converted, near } = await convertStandIn([
			{
				names: ["glsl_body"],
				slots: { diffuseTex2D: { key: "graph:body", read: () => TINTED } },
			},
		]);
		expect(converted.graphTextures).toBe(1);
		const body = byName.get("glsl_body");
		const weapon = byName.get("glsl_weapon");
		expect(
			await near(body?.getBaseColorTexture()?.getImage(), [30, 120, 220])
		).toBe(true);
		expect(
			await near(weapon?.getBaseColorTexture()?.getImage(), [128, 128, 128])
		).toBe(true);
		// No emissionScale on the body: the glow is the texture at 1.
		expect(body?.getEmissiveFactor()).toEqual([1, 1, 1]);
	});

	test("a plain colour material takes its diffuse value (c80b365 drew it white)", async () => {
		const { byName } = await convertStandIn([]);
		const slime = byName.get("glsl_slimeFront");
		const [r, g, b, a] = slime?.getBaseColorFactor() ?? [];
		expect([r, g, b].map((v) => Number(v?.toFixed(3)))).toEqual([
			0.117, 0.021, 0.184,
		]);
		expect(a).toBeCloseTo(0.233, 3);
		expect(slime?.getAlphaMode()).toBe("BLEND");
	});

	test("an override for every material reaches each one", async () => {
		const { converted } = await convertStandIn([
			{
				names: [":reserved:AllMaterial"],
				slots: { utilTex2D: { key: "graph:util", read: () => TINTED } },
			},
		]);
		expect(converted.graphTextures).toBe(3);
	});
});

test("a glow brighter than 1 keeps its brightness as KHR_materials_emissive_strength", async () => {
	// dragonling_bosscharger glsl_body1 sets emissionScale 1.33.
	const [weapon, slime, body] = REAL_MATERIALS as [
		ScMaterial,
		ScMaterial,
		ScMaterial,
	];
	const floats = { ...body.variables?.floats, emissionScale: 1.33 };
	const charger = { ...body, variables: { ...body.variables, floats } };
	const { byName } = await convertStandIn([], [weapon, slime, charger]);
	const glow = byName.get("glsl_body");
	expect(glow?.getEmissiveFactor()).toEqual([1, 1, 1]);
	expect(
		glow
			?.getExtension<EmissiveStrength>("KHR_materials_emissive_strength")
			?.getEmissiveStrength()
	).toBeCloseTo(1.33, 5);
	expect(
		byName.get("glsl_weapon")?.getExtension("KHR_materials_emissive_strength")
	).toBeNull();
});

test("a chaos variant's shardboss material is listed as not carried, with no colour made up", async () => {
	// dragonling_dungeonbossmelee_chaos_rig_highres: the whole body is this one material.
	const chaos: ScMaterial = {
		name: "glsl_chaos",
		shader: "shardboss",
		variables: {
			floats: { projMode: 1 },
			textures: { projTex2D: "sc3d/shardboss_dots.sctx#repeat" },
		},
	};
	const { byName, converted } = await convertStandIn([], [chaos]);
	expect(converted.notCarried).toEqual([
		'material glsl_chaos: the game draws it with the "shardboss" shader, whose look glTF cannot carry; only its plain values are kept',
	]);
	const body = byName.get("glsl_chaos");
	expect(body?.getBaseColorFactor()).toEqual([1, 1, 1, 1]);
	expect(body?.getBaseColorTexture()).toBeNull();
	expect(body?.getEmissiveFactor()).toEqual([0, 0, 0]);
	const { converted: uber } = await convertStandIn([]);
	expect(uber.notCarried).toEqual([]);
});
