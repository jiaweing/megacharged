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
import { alignGlb, glbJson } from "./glb";
import { matchGraph } from "./graph";
import { addIdle } from "./idle";
import { applyMaterial, TextureMaker } from "./materials";
import { textureAsset } from "./resolve";

/**
 * Turns one decoded rig (plain glb from decoder.ts) into the web model: the
 * game's "uber" shader settings become glTF PBR materials with the .sctx
 * textures (materials.ts), the idle clip is added as the model's one
 * animation (idle.ts), and the file is shrunk with meshopt compression
 * (quantized vertices and keyframes) and WebP textures.
 */

/** Longest side of a texture in the web model. */
export const TEXTURE_SIZE = 512;
const WEBP_QUALITY = 80;

export interface ConvertInput {
	/** Finished textures of the prefab's texture graph (graph.ts). */
	graph?: RgbaImage[];
	/** Plain glb of the idle clip, when there is one. */
	idle?: Uint8Array;
	/** Decodes a texture asset (path without "assets/") to RGBA. */
	readTexture: (asset: string) => RgbaImage;
	/** Plain glb of the rig. */
	rig: Uint8Array;
}

export interface ConvertedModel {
	animated: boolean;
	bytes: Uint8Array;
	/** Rig textures replaced by the prefab's texture graph. */
	graphTextures: number;
	/** Size of the model's bounding box, in the file's units. */
	size: [number, number, number];
	textures: number;
	triangles: number;
}

let io: NodeIO | undefined;

async function modelIo(): Promise<NodeIO> {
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

/** The game is Z up; glTF and the web viewer are Y up. */
function makeYUp(doc: Document): void {
	const root = doc.getRoot();
	for (const scene of root.listScenes()) {
		const upright = doc
			.createNode("upright")
			.setRotation([-Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
		for (const child of scene.listChildren()) {
			scene.removeChild(child);
			upright.addChild(child);
		}
		scene.addChild(upright);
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

export async function convertModel(
	input: ConvertInput
): Promise<ConvertedModel> {
	const reader = await modelIo();
	const rig = alignGlb(input.rig);
	const doc = await reader.readBinary(rig);
	const scMaterials = glbJson(rig).materials ?? [];
	const textures = new TextureMaker(doc, input.readTexture);
	let graphMatches = 0;
	if (input.graph?.length) {
		const assets = new Set(
			scMaterials.flatMap((m) =>
				Object.values(m.variables?.textures ?? {}).map(textureAsset)
			)
		);
		const originals = new Map<string, RgbaImage>();
		for (const asset of assets) {
			try {
				originals.set(asset, textures.image(asset));
			} catch {
				// A texture that cannot be read is left to applyMaterial to report.
			}
		}
		const firstColor = scMaterials.find(
			(m) => m.variables?.textures?.diffuseTex2D
		)?.variables?.textures?.diffuseTex2D;
		const replaced = matchGraph(
			input.graph,
			originals,
			firstColor ? textureAsset(firstColor) : undefined
		);
		textures.replace(replaced);
		graphMatches = replaced.size;
	}
	const materials = doc.getRoot().listMaterials();
	for (const [index, material] of materials.entries()) {
		const sc = scMaterials[index];
		if (sc) {
			// biome-ignore lint/performance/noAwaitInLoops: one material at a time bounds memory
			await applyMaterial(material, sc, textures);
		}
	}
	const animated = input.idle
		? addIdle(doc, await reader.readBinary(alignGlb(input.idle)))
		: false;
	makeYUp(doc);

	await doc.transform(
		dedup(),
		prune({ keepLeaves: false }),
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
	const scene =
		doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
	const bounds = scene ? getBounds(scene) : { max: [0, 0, 0], min: [0, 0, 0] };
	const size = bounds.max.map((max, i) => max - (bounds.min[i] ?? 0)) as [
		number,
		number,
		number,
	];
	return {
		animated,
		bytes: await reader.writeBinary(doc),
		graphTextures: graphMatches,
		size,
		textures: doc.getRoot().listTextures().length,
		triangles: triangleCount(doc),
	};
}
