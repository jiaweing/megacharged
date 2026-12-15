import { describe, expect, test } from "bun:test";
import { Document, NodeIO } from "@gltf-transform/core";
import {
	ALL_EXTENSIONS,
	type EmissiveStrength,
} from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import sharp from "sharp";

import type { RgbaImage } from "../src/art/image";
import { convertModel, type MaterialOverride } from "../src/models/convert";
import {
	applyMaterial,
	metalRoughSpecular,
	type ScMaterial,
	solidColour,
	TextureMaker,
} from "../src/models/materials";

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
	/** Whether the texture's pixel at `x`, `y` (top left by default) is near `rgb`. */
	const near = async (
		image: Uint8Array | null | undefined,
		rgb: number[],
		[x, y] = [0, 0]
	) => {
		if (!image) {
			return false;
		}
		const { data, info } = await sharp(image)
			.raw()
			.toBuffer({ resolveWithObject: true });
		const at = (y * info.width + x) * info.channels;
		return rgb.every(
			(value, i) => Math.abs((data[at + i] as number) - value) <= WEBP_SLACK
		);
	};
	return { byName, converted, near };
}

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

test("a chaos variant's shardboss material takes the shader's purple, not the white of its plain values", async () => {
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
	expect(converted.notCarried).toEqual([]);
	const body = byName.get("glsl_chaos");
	const [red, green, blue, alpha] = body?.getBaseColorFactor() ?? [];
	expect(red).toBeCloseTo(0.1506, 3);
	expect(green).toBe(0);
	expect(blue).toBeCloseTo(0.4556, 3);
	expect(alpha).toBe(1);
	expect(body?.getBaseColorTexture()).toBeNull();
	expect(body?.getMetallicFactor()).toBe(0);
	expect(body?.getRoughnessFactor()).toBe(1);
	const glow = body?.getEmissiveFactor() ?? [];
	expect(glow[0]).toBeCloseTo(0.0233, 3);
	expect(glow[2]).toBeCloseTo(0.0756, 3);
	const { converted: uber } = await convertStandIn([]);
	expect(uber.notCarried).toEqual([]);
});

test("a fire material is still listed as not carried, with no colour made up", async () => {
	// phantomthread_headgear_legendary_01 streaks_vfx_mat
	const fire: ScMaterial = {
		name: "streaks_vfx_mat",
		shader: "fire",
		variables: { floats: { colorSource: 1 } },
	};
	// With a textured uber part beside it, as on the headgear: a model of
	// only white parts fails the colour check (models-colour-check.test.ts).
	const { byName, converted } = await convertStandIn(
		[],
		[...REAL_MATERIALS.slice(0, 1), fire]
	);
	expect(converted.notCarried).toEqual([
		'material streaks_vfx_mat: the game draws it with the "fire" shader, whose look glTF cannot carry; only its plain values are kept',
	]);
	expect(byName.get("streaks_vfx_mat")?.getBaseColorFactor()).toEqual([
		1, 1, 1, 1,
	]);
});

test("a glow at scale 0 is off, also for a lit value (the walking prison's cook pot)", async () => {
	// dragonling_walkingprison_rig_highres w01_cookpot_GLSL_MAIN
	const cookpot: ScMaterial = {
		name: "w01_cookpot_GLSL_MAIN",
		shader: "uber",
		variables: {
			floats: {
				colorSource: 1,
				emissionScale: 0,
				emissionSource: 0,
				metalnessSource: 2,
				opacitySource: 0,
				roughnessSource: 2,
				specularitySource: 2,
			},
			floatVectors: { emission: [1, 1, 1, 1] },
			textures: {
				diffuseTex2D: "sc3d/w01_dc_set01_tex_nocompress.sctx#repeat",
			},
		},
	};
	const { byName } = await convertStandIn([], [cookpot]);
	expect(byName.get("w01_cookpot_GLSL_MAIN")?.getEmissiveFactor()).toEqual([
		0, 0, 0,
	]);
});

describe("specularity", () => {
	/** Red, green and blue of the texture's pixel at `x`, `y`. */
	const pixel = async (
		image: Uint8Array | null | undefined,
		[x, y] = [0, 0]
	): Promise<number[]> => {
		const { data, info } = await sharp(image ?? new Uint8Array())
			.raw()
			.toBuffer({ resolveWithObject: true });
		const at = (y * info.width + x) * info.channels;
		return [0, 1, 2].map((i) => data[at + i] as number);
	};

	test("the mrs map's blue goes to red with roughness in green and metalness in blue", () => {
		const all = { metalness: true, roughness: true, specularity: true };
		expect([
			...metalRoughSpecular(all)(new Uint8Array([10, 20, 30, 40])),
		]).toEqual([30, 20, 10, 255]);
		const roughOnly = { metalness: false, roughness: true, specularity: false };
		expect([
			...metalRoughSpecular(roughOnly)(new Uint8Array([10, 20, 30, 40])),
		]).toEqual([255, 20, 255, 255]);
	});

	test("a textured weapon keeps its specularity in the texture's red", async () => {
		const { byName } = await convertStandIn([
			{
				names: ["glsl_weapon"],
				slots: { utilTex2D: { key: "graph:mrs", read: () => TINTED } },
			},
		]);
		const weapon = byName.get("glsl_weapon");
		expect(weapon?.getExtras()).toEqual({
			specularity: { from: "texture", value: 1 },
		});
		expect(weapon?.getMetallicFactor()).toBe(1);
		const [red = 0, green = 0, blue = 0] = await pixel(
			weapon?.getMetallicRoughnessTexture()?.getImage()
		);
		// TINTED is metalness 30, roughness 120, specularity 220.
		expect(Math.abs(red - 220)).toBeLessThanOrEqual(WEBP_SLACK);
		expect(Math.abs(green - 120)).toBeLessThanOrEqual(WEBP_SLACK);
		expect(Math.abs(blue - 30)).toBeLessThanOrEqual(WEBP_SLACK);
	});

	test("a one colour mrs map becomes plain values, specularity included", async () => {
		const solid: RgbaImage = {
			data: new Uint8Array(
				Array.from({ length: SIDE * SIDE }, () => [51, 102, 204, 255]).flat()
			),
			height: SIDE,
			width: SIDE,
		};
		const { byName } = await convertStandIn([
			{
				names: ["glsl_weapon"],
				slots: { utilTex2D: { key: "graph:solid", read: () => solid } },
			},
		]);
		const weapon = byName.get("glsl_weapon");
		expect(weapon?.getMetallicRoughnessTexture()).toBeNull();
		expect(weapon?.getMetallicFactor()).toBeCloseTo(0.2, 3);
		expect(weapon?.getRoughnessFactor()).toBeCloseTo(0.4, 3);
		const kept = weapon?.getExtras().specularity as {
			from: string;
			value: number;
		};
		expect(kept.from).toBe("value");
		expect(kept.value).toBeCloseTo(0.8, 3);
	});

	test("a plain value, a vertex colour and no value at all each keep their own", async () => {
		// mechaflora_boss_duoranged body_mat sets specularitySource 0 with a value.
		const matte: ScMaterial = {
			name: "glsl_matte",
			shader: "uber",
			variables: {
				floats: {
					colorSource: 0,
					metalnessSource: 0,
					roughness: 0.8,
					roughnessSource: 0,
					specularity: 0.13,
					specularitySource: 0,
				},
				floatVectors: { diffuse: [0.5, 0.4, 0.3, 1] },
			},
		};
		// beetle_strongbuffer glsl_horn reads it from the vertex colour's blue.
		const horn: ScMaterial = {
			name: "glsl_horn",
			shader: "uber",
			variables: {
				floats: {
					colorSource: 0,
					metalnessSource: 0,
					roughnessSource: 0,
					specularitySource: 2,
				},
				floatVectors: { diffuse: [0.5, 0.4, 0.3, 1] },
			},
		};
		const { byName } = await convertStandIn([], [matte, horn]);
		expect(byName.get("glsl_matte")?.getExtras()).toEqual({
			specularity: { from: "value", value: 0.13 },
		});
		// The vertex colour is its data, not its colour.
		expect(byName.get("glsl_horn")?.getExtras()).toEqual({
			specularity: { from: "vertex", value: 1 },
			vertexTint: false,
		});
		// The slime of REAL_MATERIALS has no map and no value: the game's 0.
		const { byName: real } = await convertStandIn([]);
		expect(real.get("glsl_slimeFront")?.getExtras()).toEqual({
			specularity: { from: "value", value: 0 },
		});
	});

	test("a metalness value stays whole when only roughness comes from the map", () => {
		const pixels = new Uint8Array([200, 90, 60, 255]);
		const [, , blue] = metalRoughSpecular({
			metalness: false,
			roughness: true,
			specularity: true,
		})(pixels);
		expect(blue).toBe(255);
	});

	test("solidColour folds within prune's spread only", () => {
		expect(
			solidColour(new Uint8Array([10, 20, 30, 255, 11, 21, 31, 255]))
		).toEqual([10.5 / 255, 20.5 / 255, 30.5 / 255, 1]);
		expect(
			solidColour(new Uint8Array([10, 20, 30, 255, 20, 20, 30, 255]))
		).toBeUndefined();
	});
});

test("a weapon or gadget model is tagged for the gear light; a creature is not", async () => {
	await MeshoptDecoder.ready;
	const io = new NodeIO()
		.registerExtensions(ALL_EXTENSIONS)
		.registerDependencies({ "meshopt.decoder": MeshoptDecoder });
	const lookOf = async (look?: "gear") => {
		const { bytes } = await convertModel({
			...(look ? { look } : {}),
			readTexture: () => GREY,
			rig: standInRig(REAL_MATERIALS),
		});
		const doc = await io.readBinary(bytes);
		const scene =
			doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
		return scene?.getExtras().gameLook;
	};
	expect(await lookOf("gear")).toBe("gear");
	expect(await lookOf()).toBeUndefined();
});

test("colour and glow keep their rgb where the game texture's alpha is 0 (the shader reads rgb only)", async () => {
	// Like tg_cat_bosssmeltmaster_dg texture0: a full colour atlas with alpha 0
	// throughout. The colour sits in the left half of the top rows only, so a
	// row filled with its first pixel shows.
	const clear = (image: RgbaImage): RgbaImage => ({
		...image,
		data: image.data.map((v, i) => {
			if (i % 4 === 3) {
				return 0;
			}
			return Math.floor(i / 4) % SIDE < SIDE / 2 ? v : 0;
		}),
	});
	const { byName, near } = await convertStandIn([
		{
			names: ["glsl_body"],
			slots: {
				diffuseTex2D: { key: "graph:d", read: () => clear(TINTED) },
				emissionTex2D: {
					key: "graph:e",
					read: () => clear(halves(200, 40, 60)),
				},
			},
		},
	]);
	const body = byName.get("glsl_body");
	const base = body?.getBaseColorTexture()?.getImage();
	const glow = body?.getEmissiveTexture()?.getImage();
	const right: [number, number] = [SIDE - 3, 2];
	expect(await near(base, [30, 120, 220])).toBe(true);
	expect(await near(base, [0, 0, 0], right)).toBe(true);
	expect(await near(glow, [200, 40, 60])).toBe(true);
	expect(await near(glow, [0, 0, 0], right)).toBe(true);
	expect(body?.getAlphaMode()).toBe("OPAQUE");
});

/** One primitive with this uber material and a black vertex colour. */
async function uberWithVertexColour(floats: Partial<Record<string, number>>) {
	const doc = new Document();
	const buffer = doc.createBuffer();
	const material = doc.createMaterial("glsl_mask");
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
		)
		.setAttribute(
			"COLOR_0",
			doc
				.createAccessor()
				.setType("VEC4")
				.setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0.5, 0.2, 0, 1]))
				.setBuffer(buffer)
		);
	doc.createMesh().addPrimitive(primitive);
	await applyMaterial(
		material,
		{
			name: "glsl_mask",
			shader: "uber",
			variables: {
				floats,
				floatVectors: { diffuse: [0.5, 0.4, 0.3, 1] },
				textures: { diffuseTex2D: "sc3d/mask_basecolor.sctx#repeat" },
			},
		},
		new TextureMaker(doc, () => GREY)
	);
	return { material, primitive };
}

describe("vertex colour", () => {
	test("the Corrupt Spirit's mask: a texture coloured surface drops its black vertex colour, which the game never tints by", async () => {
		// dragonling_spiritboss glsl_mask: colour, metalness, roughness and
		// specularity from textures, a mostly black COLOR_0.
		const { primitive } = await uberWithVertexColour({
			colorSource: 1,
			emissionSource: 2,
			metalnessSource: 1,
			roughnessSource: 1,
			specularitySource: 1,
		});
		expect(primitive.getAttribute("COLOR_0")).toBeNull();
	});

	test("a plain value colour drops it too", async () => {
		const { primitive } = await uberWithVertexColour({ colorSource: 0 });
		expect(primitive.getAttribute("COLOR_0")).toBeNull();
	});

	test("with the vertex colour as the colour source it stays and tints", async () => {
		const { material, primitive } = await uberWithVertexColour({
			colorSource: 2,
		});
		expect(primitive.getAttribute("COLOR_0")).not.toBeNull();
		expect(material.getExtras().vertexTint).toBeUndefined();
	});

	test("as data only (specularity in its blue) it stays, marked not to tint", async () => {
		const { material, primitive } = await uberWithVertexColour({
			colorSource: 0,
			specularitySource: 2,
		});
		expect(primitive.getAttribute("COLOR_0")).not.toBeNull();
		expect(material.getExtras().vertexTint).toBe(false);
	});
});
