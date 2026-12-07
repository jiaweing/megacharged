import type { Document, Material } from "@gltf-transform/core";
import { KHRMaterialsEmissiveStrength } from "@gltf-transform/extensions";

/**
 * The game's glow ("emission") as glTF, read from the uber fragment shader
 * of 14.4.0 (SPIR-V, see the model colours notes):
 * - value source (emissionSource 0): `rgb += u_emission.rgb * u_emissionScale`;
 * - texture source (1): only when `u_emissionScale != 0`,
 *   `rgb += emissionTex.rgb^2 * u_emissionScale` (the shader squares texture
 *   samples, a gamma 2 decode; glTF decodes the sRGB texture the same way);
 * - any other source: the shader has no glow term for it.
 * The glow is added after the lighting, so it is pure added light: glTF
 * emissive. The texture's alpha, the base colour, rim light and fresnel play
 * no part. A material without emissionScale gets 1: the game's files set it
 * to 0 explicitly to switch the glow off (13 rig materials in 14.4.0), which
 * they would not need if 0 were the default.
 */

const VALUE_SOURCE = 0;
const TEXTURE_SOURCE = 1;
const DEFAULT_SCALE = 1;

export interface Emission {
	/** Linear rgb, each at most 1 (glTF emissiveFactor). */
	factor: [number, number, number];
	/** KHR_materials_emissive_strength, when the glow is brighter than 1. */
	strength?: number;
	/** Whether the factor multiplies the material's emission texture. */
	texture: boolean;
}

const NONE: Emission = { factor: [0, 0, 0], texture: false };

/** Splits a linear colour into a factor (max 1) and a strength. */
function split(rgb: [number, number, number], texture: boolean): Emission {
	const clean = rgb.map((v) => Math.max(0, Number.isFinite(v) ? v : 0)) as [
		number,
		number,
		number,
	];
	const peak = Math.max(...clean);
	if (peak === 0) {
		return NONE;
	}
	if (peak <= 1) {
		return { factor: clean, texture };
	}
	return {
		factor: clean.map((v) => v / peak) as [number, number, number],
		strength: peak,
		texture,
	};
}

/**
 * The glow of a material: `hasTexture` is whether its emission slot holds a
 * readable texture.
 */
export function gameEmission(
	floats: Partial<Record<string, number>>,
	vectors: Partial<Record<string, number[]>>,
	hasTexture: boolean
): Emission {
	const scale = floats.emissionScale ?? DEFAULT_SCALE;
	const source = floats.emissionSource ?? TEXTURE_SOURCE;
	if (source === TEXTURE_SOURCE) {
		return hasTexture ? split([scale, scale, scale], true) : NONE;
	}
	if (source === VALUE_SOURCE) {
		const [r = 0, g = 0, b = 0] = vectors.emission ?? [];
		return split([r * scale, g * scale, b * scale], false);
	}
	return NONE;
}

/** Sets a glow brighter than 1 with KHR_materials_emissive_strength. */
export function setEmissiveStrength(
	doc: Document,
	material: Material,
	strength: number | undefined
): void {
	if (strength === undefined) {
		return;
	}
	const extension = doc.createExtension(KHRMaterialsEmissiveStrength);
	material.setExtension(
		KHRMaterialsEmissiveStrength.EXTENSION_NAME,
		extension.createEmissiveStrength().setEmissiveStrength(strength)
	);
}
