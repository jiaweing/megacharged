import type { Document, Material, Texture } from "@gltf-transform/core";
import sharp from "sharp";

import type { RgbaImage } from "../art/image";
import { PREFAB_SLOTS, type PrefabSlot } from "./prefab";
import { textureAsset } from "./resolve";

/**
 * The game's "uber" shader settings of one material (SC_shader) as glTF PBR
 * values and textures.
 */

const TEXTURE_SOURCE = 1;
const FULL = 255;
const ROUGHNESS_DEFAULT = 0.6;

/** The game's material as the decoder leaves it (SC_shader). */
export interface ScMaterial {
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

/**
 * A picture for a texture slot: a texture asset the rig names, or a texture
 * graph output the prefab puts in the slot. `key` names it uniquely.
 */
export interface TextureRef {
	key: string;
	read: () => RgbaImage;
}

/** Texture slots of a material, in place of the rig's own textures. */
export type SlotTextures = Partial<Record<PrefabSlot, TextureRef>>;

export class TextureMaker {
	private readonly made = new Map<string, Texture>();
	private readonly doc: Document;
	private readonly read: (asset: string) => RgbaImage;
	private readonly images = new Map<string, RgbaImage>();

	constructor(doc: Document, read: (asset: string) => RgbaImage) {
		this.doc = doc;
		this.read = read;
	}

	/** The rig's own texture reference ("sc3d/x.sctx#repeat") as a TextureRef. */
	asset(reference: string): TextureRef {
		const asset = textureAsset(reference);
		return { key: asset, read: () => this.read(asset) };
	}

	readable(ref: TextureRef): boolean {
		try {
			this.image(ref);
			return true;
		} catch {
			return false;
		}
	}

	image(ref: TextureRef): RgbaImage {
		let image = this.images.get(ref.key);
		if (!image) {
			image = ref.read();
			this.images.set(ref.key, image);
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

interface MaterialParts {
	floats: Partial<Record<string, number>>;
	/** Whether a channel ("color", "metalness") comes from its texture. */
	fromTexture: (name: string) => boolean;
	/** Readable textures by slot. */
	refs: SlotTextures;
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
			opacity ? `${color.key}+${opacity.key}` : color.key,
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
			`${util.key}:mr`,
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
				emission.key,
				async () => new Uint8Array(await png(textures.image(emission)))
			)
		);
		material.setEmissiveFactor([strength, strength, strength]);
		return;
	}
	const [r = 0, g = 0, b = 0] = vectors.emission ?? [];
	material.setEmissiveFactor([clamp01(r), clamp01(g), clamp01(b)]);
}

/**
 * The material's texture per slot: the prefab's texture graph output where
 * it fills the slot, else the rig's own texture. A texture that cannot be
 * read (some materials name an artist's file the APK does not have) is left
 * out; the material falls back to its plain values.
 */
function slotTextures(
	sc: ScMaterial,
	textures: TextureMaker,
	overrides: SlotTextures
): SlotTextures {
	const out: SlotTextures = {};
	for (const slot of PREFAB_SLOTS) {
		const own = sc.variables?.textures?.[slot];
		const ref = overrides[slot] ?? (own ? textures.asset(own) : undefined);
		if (ref && textures.readable(ref)) {
			out[slot] = ref;
		}
	}
	return out;
}

export async function applyMaterial(
	material: Material,
	sc: ScMaterial,
	textures: TextureMaker,
	overrides: SlotTextures = {}
): Promise<void> {
	const floats = sc.variables?.floats ?? {};
	const parts: MaterialParts = {
		floats,
		fromTexture: (name) =>
			(floats[`${name}Source`] ?? TEXTURE_SOURCE) === TEXTURE_SOURCE,
		refs: slotTextures(sc, textures, overrides),
		textures,
		vectors: sc.variables?.floatVectors ?? {},
	};
	material.setDoubleSided(Boolean(sc.doubleSided));
	await applyColor(material, parts);
	await applySurface(material, parts);
	await applyEmission(material, parts);
}
