import { type Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import {
	dedup,
	getBounds,
	meshopt,
	prune,
	resample,
	textureCompress,
	weld,
} from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

import type { RgbaImage } from "../art/image";
import { dropBuried } from "./buried";
import { checkColour, colourlessError } from "./colour-check";
import { addEffects, type ModelEffects } from "./effects";
import { alignGlb, glbJson } from "./glb";
import { applyGolden } from "./golden";
import { addIdle } from "./idle";
import {
	applyMaterial,
	otherShader,
	type ScMaterial,
	type SlotTextures,
	TextureMaker,
} from "./materials";
import { ALL_MATERIALS } from "./prefab";

/**
 * Turns one decoded rig (plain glb from decoder.ts) into the web model: the
 * game's "uber" shader settings become glTF PBR materials with the .sctx
 * textures (materials.ts), the rig takes the pose of its idle clip, which is
 * added as the model's one animation (idle.ts), what that pose keeps under
 * the ground is left out (buried.ts), and the file is shrunk with meshopt
 * compression (quantized vertices and keyframes) and WebP textures.
 */

/** Longest side of a texture in the web model. */
export const TEXTURE_SIZE = 512;
const WEBP_QUALITY = 80;

/** A prefab's texture slots for the materials it names (prefab.ts). */
export interface MaterialOverride {
	/** Material names; ALL_MATERIALS for every material. */
	names: string[];
	slots: SlotTextures;
}

export interface ConvertInput {
	/** The prefab's particle effects (effects.ts), when it has some. */
	effects?: ModelEffects;
	/** The golden variant of a weapon skin (golden.ts). */
	golden?: boolean;
	/** Plain glb of the idle clip, when there is one. */
	idle?: Uint8Array;
	/**
	 * "gear" for a weapon or gadget: kept in the scene's extras as gameLook,
	 * so the site lights it as the game's gear screen does (game-light.ts).
	 */
	look?: "gear";
	/** The prefab's texture slots, in prefab order (a later block wins). */
	overrides?: MaterialOverride[];
	/** Decodes a texture asset (path without "assets/") to RGBA. */
	readTexture: (asset: string) => RgbaImage;
	/** Plain glb of the rig. */
	rig: Uint8Array;
	/**
	 * Quarter turns about the up axis, counterclockwise seen from above, for
	 * gear that lies on its side in the game (wanted.ts GEAR_TURNS).
	 */
	turn?: number;
}

export interface ConvertedModel {
	animated: boolean;
	bytes: Uint8Array;
	/** Material texture slots filled from the prefab's texture graphs. */
	graphTextures: number;
	/**
	 * What is not carried: the look of a material (materials.ts otherShader),
	 * or an effect (effects.ts).
	 */
	notCarried: string[];
	/** Size of the model's bounding box, in the file's units. */
	size: [number, number, number];
	textures: number;
	triangles: number;
}

let io: NodeIO | undefined;

/** Reads and writes the web models (meshopt compressed). */
export async function modelIo(): Promise<NodeIO> {
	if (!io) {
		await MeshoptEncoder.ready;
		await MeshoptDecoder.ready;
		io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
			"meshopt.decoder": MeshoptDecoder,
			"meshopt.encoder": MeshoptEncoder,
		});
	}
	return io;
}

/**
 * The game is Z up; glTF and the web viewer are Y up. `turn` quarter turns
 * about the up axis (counterclockwise seen from above) go on top.
 */
export function makeYUp(doc: Document, turn = 0): void {
	const root = doc.getRoot();
	const half = (turn * Math.PI) / 4;
	for (const scene of root.listScenes()) {
		const upright = doc
			.createNode("upright")
			.setRotation([-Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
		for (const child of scene.listChildren()) {
			scene.removeChild(child);
			upright.addChild(child);
		}
		if (turn === 0) {
			scene.addChild(upright);
		} else {
			const turned = doc
				.createNode("turn")
				.setRotation([0, Math.sin(half), 0, Math.cos(half)]);
			turned.addChild(upright);
			scene.addChild(turned);
		}
	}
}

const triangleCount = (doc: Document): number =>
	doc
		.getRoot()
		.listMeshes()
		.flatMap((mesh) => mesh.listPrimitives())
		.reduce((sum, primitive) => {
			const count =
				primitive.getIndices()?.getCount() ??
				primitive.getAttribute("POSITION")?.getCount() ??
				0;
			return sum + Math.floor(count / 3);
		}, 0);

/** The slots the prefab fills for one material, later blocks winning. */
function overridesOf(
	sc: ScMaterial,
	overrides: MaterialOverride[]
): SlotTextures {
	const out: SlotTextures = {};
	for (const override of overrides) {
		const named = override.names.some(
			(name) => name === ALL_MATERIALS || name === sc.name
		);
		if (named) {
			Object.assign(out, override.slots);
		}
	}
	return out;
}

export async function convertModel(
	input: ConvertInput
): Promise<ConvertedModel> {
	const reader = await modelIo();
	const rig = alignGlb(input.rig);
	const doc = await reader.readBinary(rig);
	const scMaterials = glbJson(rig).materials ?? [];
	const textures = new TextureMaker(doc, input.readTexture);
	let graphSlots = 0;
	const notCarried: string[] = [];
	const materials = doc.getRoot().listMaterials();
	for (const [index, material] of materials.entries()) {
		const sc = scMaterials[index];
		if (sc) {
			const slots = overridesOf(sc, input.overrides ?? []);
			graphSlots += Object.keys(slots).length;
			const other = otherShader(sc);
			if (other) {
				notCarried.push(other);
			}
			// biome-ignore lint/performance/noAwaitInLoops: one material at a time bounds memory
			await applyMaterial(material, sc, textures, slots);
		}
	}
	if (input.golden) {
		applyGolden(doc);
	}
	const animated = input.idle
		? addIdle(doc, await reader.readBinary(alignGlb(input.idle)))
		: false;
	if (input.idle) {
		dropBuried(doc);
	}
	if (input.effects) {
		notCarried.push(...addEffects(doc, input.effects));
	}
	makeYUp(doc, input.turn);

	await doc.transform(
		dedup(),
		// An effect is an empty node that only its extras keep.
		prune({ keepExtras: Boolean(input.effects), keepLeaves: false }),
		weld(),
		resample(),
		textureCompress({
			encoder: sharp,
			quality: WEBP_QUALITY,
			resize: [TEXTURE_SIZE, TEXTURE_SIZE],
			targetFormat: "webp",
		}),
		meshopt({ encoder: MeshoptEncoder, level: "medium" })
	);
	const colour = checkColour(doc);
	if (colour.allWhite) {
		// A white model is a failed import: the models step lists it in its
		// failures and the record keeps its 2D art.
		throw new Error(colourlessError(colour.colourless));
	}
	const scene =
		doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
	if (scene && input.look) {
		scene.setExtras({ ...scene.getExtras(), gameLook: input.look });
	}
	const bounds = scene ? getBounds(scene) : { max: [0, 0, 0], min: [0, 0, 0] };
	const size = bounds.max.map((max, i) => max - (bounds.min[i] ?? 0)) as [
		number,
		number,
		number,
	];
	return {
		animated,
		bytes: await reader.writeBinary(doc),
		graphTextures: graphSlots,
		notCarried,
		size,
		textures: doc.getRoot().listTextures().length,
		triangles: triangleCount(doc),
	};
}
