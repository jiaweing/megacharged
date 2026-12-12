import type { Document } from "@gltf-transform/core";

import { applyShardboss } from "./shardboss";

/**
 * The golden variant of a weapon skin. The game unlocks a golden copy of
 * every skin of a weapon with its overlay ("This Overlay also unlocks Golden
 * Variants of all your Skins for this Weapon!"); 14.4.0 has no prefab or
 * material for it, only the texture sc3d/chaosgold_dots.sctx, which no asset
 * names, so the game sets it from code. Its red and green channels differ,
 * and the one branch of the chaos ("shardboss") shader that reads both is
 * projMode 3, whose colours run from dark brown through orange to a
 * gold-white rim. So the golden copy is the skin's own mesh with every
 * material drawn by that branch over the gold dots: the same rule the
 * chaos monsters follow (shardboss.ts), with the site's viewer drawing the
 * shader itself (apps/web/src/components/game/chaos-skin.ts).
 */

/** The shader branch of the golden variant. */
export const GOLDEN_PROJ_MODE = 3;

/** Gives every material of the model the golden look. */
export function applyGolden(doc: Document): void {
	for (const material of doc.getRoot().listMaterials()) {
		material.setBaseColorTexture(null);
		material.setEmissiveTexture(null);
		material.setMetallicRoughnessTexture(null);
		material.setNormalTexture(null);
		material.setOcclusionTexture(null);
		applyShardboss(doc, material, { projMode: GOLDEN_PROJ_MODE });
	}
}
