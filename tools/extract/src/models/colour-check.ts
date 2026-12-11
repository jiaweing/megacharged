import type { Document } from "@gltf-transform/core";

/**
 * The colour check of the models step and of the colour scan
 * (colour-scan.ts): a part of a model with no base colour texture, no base
 * colour factor and no vertex colour (COLOR_0) draws pure white. A model
 * whose every part draws that way ends up pure white, which nothing in the
 * game does (the chaos bosses did, before their shardboss colours were
 * read), so it is a failed import, not a look. A single white part on a
 * coloured model (a glass dome, a fire streak) can be the game's own look and
 * is only listed.
 */

/** glTF's base colour factor when none is given. */
const NO_FACTOR = [1, 1, 1] as const;

const hasNoFactor = (factor: number[]): boolean =>
	NO_FACTOR.every((value, index) => factor[index] === value);

/** What the colour check found in one model. */
export interface ColourCheck {
	/** Whether the model has parts and every one of them would draw white. */
	allWhite: boolean;
	/**
	 * Names of the materials (or "(no material)") of the parts that would
	 * draw pure white, each once; empty when every part has a colour.
	 */
	colourless: string[];
}

export function checkColour(doc: Document): ColourCheck {
	const names = new Set<string>();
	let parts = 0;
	let whiteParts = 0;
	for (const mesh of doc.getRoot().listMeshes()) {
		for (const primitive of mesh.listPrimitives()) {
			parts += 1;
			if (primitive.getAttribute("COLOR_0")) {
				continue;
			}
			const material = primitive.getMaterial();
			if (!material) {
				whiteParts += 1;
				names.add("(no material)");
			} else if (
				!material.getBaseColorTexture() &&
				hasNoFactor(material.getBaseColorFactor())
			) {
				whiteParts += 1;
				names.add(material.getName() || "(no name)");
			}
		}
	}
	return {
		allWhite: parts > 0 && whiteParts === parts,
		colourless: [...names],
	};
}

/** The colourless part names of a model (see `checkColour`). */
export const colourlessParts = (doc: Document): string[] =>
	checkColour(doc).colourless;

/** The failure text of a model that would draw pure white. */
export const colourlessError = (materials: string[]): string =>
	`no base colour texture, no base colour factor and no COLOR_0 on any part (${materials.join(", ")}): it would draw pure white`;

/** The note on a coloured model with some white parts. */
export const whitePartsNote = (materials: string[]): string =>
	`white parts (no base colour texture, factor or COLOR_0): ${materials.join(", ")}`;
