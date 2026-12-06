import {
	type Accessor,
	type Document,
	type Material,
	NodeIO,
	type Texture,
} from "@gltf-transform/core";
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
import { matchGraph } from "./graph";
import { textureAsset } from "./resolve";

/**
 * Turns one decoded rig (plain glb from decoder.ts) into the web model: the
 * game's "uber" shader settings become glTF PBR materials with the .sctx
 * textures, the idle clip is added as the model's one animation, and the file
 * is shrunk with meshopt compression (quantized vertices and keyframes) and
 * WebP textures.
 */

/** Longest side of a texture in the web model. */
export const TEXTURE_SIZE = 512;
const WEBP_QUALITY = 80;
const TEXTURE_SOURCE = 1;
const FULL = 255;
const ROUGHNESS_DEFAULT = 0.6;

/** The game's material as the decoder leaves it (SC_shader). */
interface ScMaterial {
	blendMode?: number;
	doubleSided?: boolean;
	name?: string;
	shader?: string;
	variables?: {
		floats?: Partial<Record<string, number>>;
		floatVectors?: Partial<Record<string, number[]>>;
		textures?: Record<string, string>;
	};
}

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

interface GlbParts {
	bin: Uint8Array;
	json: {
		accessors?: {
			bufferView?: number;
			componentType: number;
			count: number;
			type: string;
		}[];
		bufferViews?: {
			buffer?: number;
			byteLength: number;
			byteOffset?: number;
		}[];
		buffers?: { byteLength: number }[];
		materials?: ScMaterial[];
	};
}

const GLB_HEADER = 12;
const CHUNK_HEADER = 8;
const ALIGN = 4;
const JSON_CHUNK = 0x4e_4f_53_4a;
const BIN_CHUNK = 0x00_4e_49_42;
const padded = (length: number) => Math.ceil(length / ALIGN) * ALIGN;
const COMPONENTS: Record<string, number> = {
	MAT4: 16,
	SCALAR: 1,
	VEC2: 2,
	VEC3: 3,
	VEC4: 4,
};
const COMPONENT_BYTES: Record<number, number> = {
	5120: 1,
	5121: 1,
	5122: 2,
	5123: 2,
	5125: 4,
	5126: 4,
};

function readGlb(bytes: Uint8Array): GlbParts {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const jsonLength = view.getUint32(GLB_HEADER, true);
	const jsonStart = GLB_HEADER + CHUNK_HEADER;
	const json = JSON.parse(
		new TextDecoder().decode(bytes.subarray(jsonStart, jsonStart + jsonLength))
	);
	const binAt = jsonStart + jsonLength;
	const binLength =
		binAt + CHUNK_HEADER <= bytes.length ? view.getUint32(binAt, true) : 0;
	const bin = bytes.subarray(
		binAt + CHUNK_HEADER,
		binAt + CHUNK_HEADER + binLength
	);
	return { bin, json };
}

/**
 * The decoder packs buffer views back to back, so a view of floats can start
 * at an odd byte, which glTF does not allow and loaders refuse. Copies every
 * view to a 4-byte boundary and writes the glb again.
 */
export function alignGlb(bytes: Uint8Array): Uint8Array {
	const { bin, json } = readGlb(bytes);
	json.bufferViews ??= [];
	const views = json.bufferViews;
	// Accessors the decoder left without data (all zeros) get a zero view.
	for (const accessor of json.accessors ?? []) {
		if (accessor.bufferView === undefined || !views[accessor.bufferView]) {
			accessor.bufferView = views.length;
			views.push({
				buffer: 0,
				byteLength:
					accessor.count *
					(COMPONENTS[accessor.type] ?? 1) *
					(COMPONENT_BYTES[accessor.componentType] ?? 4),
				byteOffset: bin.length + 1,
			});
		}
	}
	const total = views.reduce((sum, v) => sum + padded(v.byteLength), 0);
	const out = new Uint8Array(total);
	let at = 0;
	for (const view of views) {
		const start = view.byteOffset ?? 0;
		out.set(bin.subarray(start, start + view.byteLength), at);
		view.byteOffset = at;
		at += padded(view.byteLength);
	}
	json.buffers = [{ byteLength: total }];
	const text = new TextEncoder().encode(JSON.stringify(json));
	const jsonPadded = padded(text.length);
	const length = GLB_HEADER + CHUNK_HEADER * 2 + jsonPadded + total;
	const glb = new Uint8Array(length);
	const view = new DataView(glb.buffer);
	view.setUint32(0, 0x46_54_6c_67, true);
	view.setUint32(4, 2, true);
	view.setUint32(8, length, true);
	view.setUint32(GLB_HEADER, jsonPadded, true);
	view.setUint32(GLB_HEADER + 4, JSON_CHUNK, true);
	glb.fill(
		0x20,
		GLB_HEADER + CHUNK_HEADER,
		GLB_HEADER + CHUNK_HEADER + jsonPadded
	);
	glb.set(text, GLB_HEADER + CHUNK_HEADER);
	const binHeader = GLB_HEADER + CHUNK_HEADER + jsonPadded;
	view.setUint32(binHeader, total, true);
	view.setUint32(binHeader + 4, BIN_CHUNK, true);
	glb.set(out, binHeader + CHUNK_HEADER);
	return glb;
}

/** The JSON chunk of a glb. */
const glbJson = (bytes: Uint8Array): GlbParts["json"] => readGlb(bytes).json;

const png = (image: RgbaImage, map?: (pixels: Uint8Array) => Uint8Array) =>
	sharp(map ? map(image.data) : image.data, {
		raw: { channels: 4, height: image.height, width: image.width },
	})
		.png()
		.toBuffer();

/** Same pixels with alpha taken from the red channel of `mask`. */
async function withAlpha(
	color: RgbaImage,
	mask: RgbaImage
): Promise<Uint8Array> {
	const resized =
		mask.width === color.width && mask.height === color.height
			? mask.data
			: new Uint8Array(
					await sharp(mask.data, {
						raw: { channels: 4, height: mask.height, width: mask.width },
					})
						.resize(color.width, color.height, { fit: "fill" })
						.raw()
						.toBuffer()
				);
	const out = new Uint8Array(color.data);
	for (let i = 0; i < out.length; i += 4) {
		out[i + 3] = resized[i] as number;
	}
	return out;
}

/** glTF wants roughness in green and metalness in blue; the game's "mrs" map
 * has metalness in red, roughness in green and specularity in blue. */
const metalRough = (pixels: Uint8Array): Uint8Array => {
	const out = new Uint8Array(pixels.length);
	for (let i = 0; i < pixels.length; i += 4) {
		out[i] = FULL;
		out[i + 1] = pixels[i + 1] as number;
		out[i + 2] = pixels[i] as number;
		out[i + 3] = FULL;
	}
	return out;
};

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

class TextureMaker {
	private readonly made = new Map<string, Texture>();
	private readonly doc: Document;
	private readonly read: (asset: string) => RgbaImage;
	private readonly images = new Map<string, RgbaImage>();

	constructor(doc: Document, read: (asset: string) => RgbaImage) {
		this.doc = doc;
		this.read = read;
	}

	/** Uses these pictures in place of the named texture assets. */
	readable(reference: string): boolean {
		try {
			this.image(reference);
			return true;
		} catch {
			return false;
		}
	}

	replace(pictures: Map<string, RgbaImage>): void {
		for (const [asset, image] of pictures) {
			this.images.set(asset, image);
		}
	}

	image(reference: string): RgbaImage {
		const asset = textureAsset(reference);
		let image = this.images.get(asset);
		if (!image) {
			image = this.read(asset);
			this.images.set(asset, image);
		}
		return image;
	}

	async texture(
		key: string,
		make: () => Promise<Uint8Array>
	): Promise<Texture> {
		let texture = this.made.get(key);
		if (!texture) {
			texture = this.doc
				.createTexture(key)
				.setImage(await make())
				.setMimeType("image/png");
			this.made.set(key, texture);
		}
		return texture;
	}
}

type Slot = "diffuseTex2D" | "emissionTex2D" | "opacityTex2D" | "utilTex2D";

interface MaterialParts {
	floats: Partial<Record<string, number>>;
	/** Whether a channel ("color", "metalness") comes from its texture. */
	fromTexture: (name: string) => boolean;
	/** Texture references the APK has, by slot. */
	refs: Partial<Record<Slot, string>>;
	textures: TextureMaker;
	vectors: Partial<Record<string, number[]>>;
}

async function applyColor(
	material: Material,
	{ floats, fromTexture, refs, textures, vectors }: MaterialParts
): Promise<void> {
	const color = refs.diffuseTex2D;
	const opacity = fromTexture("opacity") ? refs.opacityTex2D : undefined;
	if (color && fromTexture("color")) {
		const base = textures.image(color);
		const texture = await textures.texture(
			opacity ? `${color}+${opacity}` : color,
			async () =>
				new Uint8Array(
					opacity
						? await png({
								...base,
								data: await withAlpha(base, textures.image(opacity)),
							})
						: await png(base)
				)
		);
		material.setBaseColorTexture(texture);
	} else {
		const [r = 1, g = 1, b = 1] = vectors.color ?? [];
		material.setBaseColorFactor([r, g, b, 1]);
	}
	const alpha = floats.opacity;
	if (opacity) {
		material.setAlphaMode("BLEND");
	} else if (alpha !== undefined && alpha < 1) {
		const [r, g, b] = material.getBaseColorFactor();
		material.setBaseColorFactor([r, g, b, clamp01(alpha)]);
		material.setAlphaMode("BLEND");
	}
}

async function applySurface(
	material: Material,
	{ floats, fromTexture, refs, textures }: MaterialParts
): Promise<void> {
	const util = refs.utilTex2D;
	const metalFromTexture = Boolean(util) && fromTexture("metalness");
	const roughFromTexture = Boolean(util) && fromTexture("roughness");
	if (util && (metalFromTexture || roughFromTexture)) {
		const texture = await textures.texture(
			`${util}:mr`,
			async () => new Uint8Array(await png(textures.image(util), metalRough))
		);
		material.setMetallicRoughnessTexture(texture);
	}
	material.setMetallicFactor(
		metalFromTexture ? 1 : clamp01(floats.metalness ?? 0)
	);
	material.setRoughnessFactor(
		roughFromTexture ? 1 : clamp01(floats.roughness ?? ROUGHNESS_DEFAULT)
	);
}

async function applyEmission(
	material: Material,
	{ floats, fromTexture, refs, textures, vectors }: MaterialParts
): Promise<void> {
	const emission = refs.emissionTex2D;
	if (emission && fromTexture("emission")) {
		const strength = clamp01(floats.emissionScale ?? 1);
		material.setEmissiveTexture(
			await textures.texture(
				emission,
				async () => new Uint8Array(await png(textures.image(emission)))
			)
		);
		material.setEmissiveFactor([strength, strength, strength]);
		return;
	}
	const [r = 0, g = 0, b = 0] = vectors.emission ?? [];
	material.setEmissiveFactor([clamp01(r), clamp01(g), clamp01(b)]);
}

async function applyMaterial(
	material: Material,
	sc: ScMaterial,
	textures: TextureMaker
): Promise<void> {
	const floats = sc.variables?.floats ?? {};
	// A texture the APK does not have (some materials name an artist's file)
	// is left out; the material falls back to its plain values.
	const refs: Partial<Record<Slot, string>> = Object.fromEntries(
		Object.entries(sc.variables?.textures ?? {}).filter(([, ref]) =>
			textures.readable(ref)
		)
	);
	const parts: MaterialParts = {
		floats,
		fromTexture: (name) =>
			(floats[`${name}Source`] ?? TEXTURE_SOURCE) === TEXTURE_SOURCE,
		refs,
		textures,
		vectors: sc.variables?.floatVectors ?? {},
	};
	material.setDoubleSided(Boolean(sc.doubleSided));
	await applyColor(material, parts);
	await applySurface(material, parts);
	await applyEmission(material, parts);
}

const copyAccessor = (doc: Document, from: Accessor): Accessor =>
	doc
		.createAccessor(from.getName())
		.setType(from.getType())
		.setArray(from.getArray()?.slice() ?? null)
		.setBuffer(doc.getRoot().listBuffers()[0] ?? doc.createBuffer());

/**
 * The decoder leaves a node's constant rotation in its stored int16 form
 * (w = 32767 for "no rotation"); every key is scaled back to unit length.
 */
function normalizeQuaternions(accessor: Accessor): void {
	const array = accessor.getArray();
	if (!array) {
		return;
	}
	for (let i = 0; i + 3 < array.length; i += 4) {
		const length = Math.hypot(
			array[i] as number,
			array[i + 1] as number,
			array[i + 2] as number,
			array[i + 3] as number
		);
		if (length > 0) {
			for (let k = 0; k < 4; k += 1) {
				array[i + k] = (array[i + k] as number) / length;
			}
		}
	}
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

/**
 * Adds the clip's channels to the rig, matched by node name (the clip files
 * carry the same skeleton). Returns whether any channel was added.
 */
function addIdle(doc: Document, clip: Document): boolean {
	const nodes = new Map(
		doc
			.getRoot()
			.listNodes()
			.map((node) => [node.getName(), node])
	);
	const animation = doc.createAnimation("idle");
	let channels = 0;
	for (const source of clip.getRoot().listAnimations()) {
		for (const channel of source.listChannels()) {
			const target = nodes.get(channel.getTargetNode()?.getName() ?? "");
			const sampler = channel.getSampler();
			const input = sampler?.getInput();
			const output = sampler?.getOutput();
			const path = channel.getTargetPath();
			if (!(target && sampler && input && output && path)) {
				continue;
			}
			const values = copyAccessor(doc, output);
			if (path === "rotation") {
				normalizeQuaternions(values);
			}
			const copy = doc
				.createAnimationSampler()
				.setInput(copyAccessor(doc, input))
				.setOutput(values)
				.setInterpolation(sampler.getInterpolation());
			animation.addSampler(copy);
			animation.addChannel(
				doc
					.createAnimationChannel()
					.setTargetNode(target)
					.setTargetPath(path)
					.setSampler(copy)
			);
			channels += 1;
		}
	}
	if (channels === 0) {
		animation.dispose();
	}
	return channels > 0;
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
