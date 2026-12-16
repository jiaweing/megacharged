import type { Document, Material, Texture } from "@gltf-transform/core";
import sharp from "sharp";

import type { RgbaImage } from "../art/image";
import { gameEmission, setEmissiveStrength } from "./emission";
import { opacitySource, uvScroll, vertexOpacity } from "./opacity";
import { PREFAB_SLOTS, type PrefabSlot } from "./prefab";
import { textureAsset } from "./resolve";
import { applyShardboss, primitivesOf, SHARDBOSS_SHADER } from "./shardboss";

/**
 * The game's "uber" shader settings of one material (SC_shader) as glTF PBR
 * values and textures.
 */

/**
 * The shader these rules are read from. "shardboss" (the chaos and portal
 * variants) builds its colour from constants and has its own rules
 * (shardboss.ts). Other game shaders ("fire") draw from built-in rules not
 * read yet; their materials get the same plain values and are listed as not
 * carried (otherShader).
 */
const UBER_SHADER = "uber";
const CARRIED_SHADERS = new Set([UBER_SHADER, SHARDBOSS_SHADER]);
const VALUE_SOURCE = 0;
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

/**
 * Same pixels, fully opaque. The uber shader reads only the rgb of its
 * colour and glow textures; their alpha holds other data (many texture
 * graph outputs have alpha 0 throughout), and the WebP encoder drops the
 * colour of fully transparent pixels.
 */
const opaque = (pixels: Uint8Array): Uint8Array => {
	const out = new Uint8Array(pixels);
	for (let i = 3; i < out.length; i += 4) {
		out[i] = FULL;
	}
	return out;
};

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

/** A white picture of the mask's size, its alpha the red channel of `mask`. */
const whiteWithAlpha = (mask: Uint8Array): Uint8Array => {
	const out = new Uint8Array(mask.length).fill(FULL);
	for (let i = 0; i < mask.length; i += 4) {
		out[i + 3] = mask[i] as number;
	}
	return out;
};

/** Which channels of the game's "mrs" map a material reads. */
interface MrsChannels {
	metalness: boolean;
	roughness: boolean;
	specularity: boolean;
}

/**
 * glTF wants roughness in green and metalness in blue; the game's "mrs" map
 * has metalness in red, roughness in green and specularity in blue.
 * Specularity goes to red, which glTF leaves unused; the site's game light
 * reads it there (apps/web/src/components/game/game-light.ts). A channel the
 * material takes from a plain value is left full, so the glTF factor alone
 * sets it.
 */
export const metalRoughSpecular =
	(channels: MrsChannels) =>
	(pixels: Uint8Array): Uint8Array => {
		const out = new Uint8Array(pixels.length);
		for (let i = 0; i < pixels.length; i += 4) {
			out[i] = channels.specularity ? (pixels[i + 2] as number) : FULL;
			out[i + 1] = channels.roughness ? (pixels[i + 1] as number) : FULL;
			out[i + 2] = channels.metalness ? (pixels[i] as number) : FULL;
			out[i + 3] = FULL;
		}
		return out;
	};

/** Same tolerance as gltf-transform's prune: 3 levels over all four channels. */
const SOLID_SPREAD = 3;

/**
 * The colour (0 to 1 per channel) of pixels that are all the same within
 * prune's tolerance, which prune would fold into the glTF factors; else
 * undefined.
 */
export function solidColour(pixels: Uint8Array): number[] | undefined {
	const low = [FULL, FULL, FULL, FULL];
	const high = [0, 0, 0, 0];
	for (let i = 0; i < pixels.length; i += 1) {
		const channel = i % 4;
		const value = pixels[i] as number;
		low[channel] = Math.min(low[channel] as number, value);
		high[channel] = Math.max(high[channel] as number, value);
	}
	const spread = Math.hypot(
		...high.map((value, channel) => value - (low[channel] as number))
	);
	if (pixels.length === 0 || spread > SOLID_SPREAD) {
		return;
	}
	return high.map(
		(value, channel) => (value + (low[channel] as number)) / 2 / FULL
	);
}

/** The game reads specularity from the blue of the vertex colour. */
const VERTEX_BLUE_SOURCE = 2;

/**
 * How shiny the game draws a surface (u_specularity or the mrs map's blue):
 * it scales the surface's shine and its rim light. Kept in the material's
 * extras as `specularity`; `from` says where the site reads it.
 */
export interface GameSpecularity {
	from: "texture" | "value" | "vertex";
	value: number;
}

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
	readonly doc: Document;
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
	const masked = opacitySource(floats);
	const opacity = masked.texture ? refs.opacityTex2D : undefined;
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
						: await png(base, opaque)
				)
		);
		material.setBaseColorTexture(texture);
	} else if ((floats.colorSource ?? TEXTURE_SOURCE) === VALUE_SOURCE) {
		// The shader uses u_diffuse as stored (no square), so it is linear.
		const [r = 1, g = 1, b = 1] = vectors.diffuse ?? [];
		material.setBaseColorFactor([clamp01(r), clamp01(g), clamp01(b), 1]);
		if (opacity) {
			material.setBaseColorTexture(
				await textures.texture(
					`white+${opacity.key}`,
					async () =>
						new Uint8Array(await png(textures.image(opacity), whiteWithAlpha))
				)
			);
		}
	}
	const alpha = floats.opacity;
	if (opacity || masked.vertex) {
		// The opacity texture of the Bombs and of Jax's Singularity is an
		// artist's file the APK does not have; the vertex colour's share of
		// the opacity still counts there.
		material.setAlphaMode("BLEND");
		material.setExtras({ ...material.getExtras(), softOpacity: true });
	} else if (alpha !== undefined && alpha < 1) {
		const [r, g, b] = material.getBaseColorFactor();
		material.setBaseColorFactor([r, g, b, clamp01(alpha)]);
		material.setAlphaMode("BLEND");
	}
}

/** A material's metalness, roughness and specularity as the glTF keeps them. */
interface Surface {
	metalness: number;
	roughness: number;
	specularity: GameSpecularity;
}

/** The plain values, for the channels that read no map. */
const plainSurface = (floats: Partial<Record<string, number>>): Surface => ({
	metalness: clamp01(floats.metalness ?? 0),
	roughness: clamp01(floats.roughness ?? ROUGHNESS_DEFAULT),
	specularity:
		floats.specularitySource === VERTEX_BLUE_SOURCE
			? { from: "vertex", value: 1 }
			: { from: "value", value: clamp01(floats.specularity ?? 0) },
});

/**
 * Each channel the map holds, as `mapped` gives it: the solid colour of a one
 * colour map, or 1 with the texture.
 */
const mappedSurface = (
	plain: Surface,
	channels: MrsChannels,
	[red, green, blue]: number[],
	from: GameSpecularity["from"]
): Surface => ({
	metalness: channels.metalness ? (blue ?? 1) : plain.metalness,
	roughness: channels.roughness ? (green ?? 1) : plain.roughness,
	specularity: channels.specularity
		? { from, value: red ?? 1 }
		: plain.specularity,
});

const MRS_CHANNELS = ["metalness", "roughness", "specularity"] as const;

async function applySurface(
	material: Material,
	{ floats, fromTexture, refs, textures }: MaterialParts
): Promise<void> {
	const util = refs.utilTex2D;
	const channels: MrsChannels = {
		metalness: Boolean(util) && fromTexture("metalness"),
		roughness: Boolean(util) && fromTexture("roughness"),
		specularity: Boolean(util) && fromTexture("specularity"),
	};
	const used = MRS_CHANNELS.filter((channel) => channels[channel]);
	let surface = plainSurface(floats);
	if (util && used.length > 0) {
		const image = textures.image(util);
		const mrs = metalRoughSpecular(channels)(image.data);
		const solid = solidColour(mrs);
		if (solid) {
			// The same everywhere: plain values instead of a texture, so the
			// specularity is not lost when prune folds a one colour texture
			// into the glTF factors, which have no place for it.
			surface = mappedSurface(surface, channels, solid, "value");
		} else {
			const texture = await textures.texture(
				`${util.key}:mrs-${used.map((channel) => channel[0]).join("")}`,
				async () => new Uint8Array(await png({ ...image, data: mrs }))
			);
			material.setMetallicRoughnessTexture(texture);
			surface = mappedSurface(surface, channels, [1, 1, 1], "texture");
		}
	}
	material.setMetallicFactor(surface.metalness);
	material.setRoughnessFactor(surface.roughness);
	material.setExtras({
		...material.getExtras(),
		specularity: surface.specularity,
	});
}

async function applyEmission(
	material: Material,
	{ floats, refs, textures, vectors }: MaterialParts
): Promise<void> {
	const emission = refs.emissionTex2D;
	const glow = gameEmission(floats, vectors, Boolean(emission));
	if (glow.texture && emission) {
		material.setEmissiveTexture(
			await textures.texture(
				emission.key,
				async () => new Uint8Array(await png(textures.image(emission), opaque))
			)
		);
	}
	material.setEmissiveFactor(glow.factor);
	setEmissiveStrength(textures.doc, material, glow.strength);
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

/**
 * Why a material's look is not carried, when the game draws it with a
 * shader these rules do not read; undefined for uber and shardboss.
 */
export function otherShader(sc: ScMaterial): string | undefined {
	return CARRIED_SHADERS.has(sc.shader ?? "")
		? undefined
		: `material ${sc.name ?? "(no name)"}: the game draws it with the "${sc.shader ?? "(none)"}" shader, whose look glTF cannot carry; only its plain values are kept`;
}

/** A channel the uber shader reads from the vertex colour has source 2. */
const VERTEX_SOURCE = 2;

/** The channels besides colour the uber shader can read from the vertex colour. */
const VERTEX_DATA_CHANNELS = ["metalness", "roughness", "specularity"] as const;

/**
 * The uber shader tints a surface by its vertex colour only when the colour
 * comes from it (colorSource 2); otherwise the vertex colour is data at most
 * (metalness in red, roughness in green, specularity or opacity in blue).
 * Opacity moves to its alpha (opacity.ts). glTF always
 * multiplies the base colour by COLOR_0, so a mask painted black in its
 * vertex colours (the Corrupt Spirit's) would draw black. So COLOR_0 is
 * dropped when no channel reads it, and kept with `extras.vertexTint` false
 * when only data does; the site then leaves the colour untinted
 * (apps/web/src/components/game/game-light.ts). A material whose colour
 * texture cannot be read keeps its vertex colour, so it is not left white.
 */
function applyVertexColour(
	doc: Document,
	material: Material,
	floats: Partial<Record<string, number>>
): void {
	const data = VERTEX_DATA_CHANNELS.some(
		(channel) => floats[`${channel}Source`] === VERTEX_SOURCE
	);
	const opacity = opacitySource(floats).vertex;
	if (opacity) {
		vertexOpacity(doc, material, floats, data);
	}
	if (floats.colorSource === VERTEX_SOURCE) {
		return;
	}
	const colourSet =
		Boolean(material.getBaseColorTexture()) ||
		floats.colorSource === VALUE_SOURCE;
	if (!colourSet) {
		return;
	}
	if (data) {
		material.setExtras({ ...material.getExtras(), vertexTint: false });
		return;
	}
	if (opacity) {
		return;
	}
	for (const primitive of primitivesOf(material)) {
		primitive.setAttribute("COLOR_0", null);
	}
}

export async function applyMaterial(
	material: Material,
	sc: ScMaterial,
	textures: TextureMaker,
	overrides: SlotTextures = {}
): Promise<void> {
	const floats = sc.variables?.floats ?? {};
	material.setDoubleSided(Boolean(sc.doubleSided));
	if (sc.shader === SHARDBOSS_SHADER) {
		applyShardboss(textures.doc, material, floats);
		return;
	}
	const parts: MaterialParts = {
		floats,
		fromTexture: (name) =>
			(floats[`${name}Source`] ?? TEXTURE_SOURCE) === TEXTURE_SOURCE,
		refs: slotTextures(sc, textures, overrides),
		textures,
		vectors: sc.variables?.floatVectors ?? {},
	};
	await applyColor(material, parts);
	await applySurface(material, parts);
	await applyEmission(material, parts);
	if (sc.shader === UBER_SHADER) {
		applyVertexColour(textures.doc, material, floats);
		const scroll = uvScroll(parts.vectors);
		if (scroll) {
			material.setExtras({ ...material.getExtras(), uvScroll: scroll });
		}
	}
}
