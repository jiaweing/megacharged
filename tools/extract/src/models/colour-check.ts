import type { Document } from "@gltf-transform/core";

/**
 * The colour check of the models step and of the colour scan
 * (colour-scan.ts): a part of a model with no base colour texture, no base
 * colour factor and no vertex colour (COLOR_0) draws pure white. In the game
 * nothing is drawn that way (the chaos bosses were, before their shardboss
 * colours were read), so such a model is a failed import, not a look.
 */

/** glTF's base colour factor when none is given. */
const NO_FACTOR = [1, 1, 1] as const;

const hasNoFactor = (factor: number[]): boolean =>
	NO_FACTOR.every((value, index) => factor[index] === value);

/**
 * Names of the materials (or "(no material)") of the parts that would draw
 * pure white, each once; empty when every part has a colour.
 */
export function colourlessParts(doc: Document): string[] {
	const names = new Set<string>();
	for (const mesh of doc.getRoot().listMeshes()) {
		for (const primitive of mesh.listPrimitives()) {
			if (primitive.getAttribute("COLOR_0")) {
				continue;
			}
			const material = primitive.getMaterial();
			if (!material) {
				names.add("(no material)");
				continue;
			}
			if (
				!material.getBaseColorTexture() &&
				hasNoFactor(material.getBaseColorFactor())
			) {
				names.add(material.getName() || "(no name)");
			}
		}
	}
	return [...names];
}

/** The failure text of a model with colourless parts. */
export const colourlessError = (materials: string[]): string =>
	`no base colour texture, no base colour factor and no COLOR_0 on ${materials.join(", ")}: it would draw pure white`;
