import type { Document } from "@gltf-transform/core";

/**
 * The golden variant of a weapon skin. The game unlocks a golden copy of
 * every skin of a weapon with its overlay ("This Overlay also unlocks Golden
 * Variants of all your Skins for this Weapon!"); 14.4.0 has no prefab or
 * material for it: the game switches on the spec constant
 * rogue_golden_weapon of its main shader (shaders/uber.frag.shader, read from
 * its SPIR-V) for the skin's own materials. That branch keeps the skin's
 * lit colours and textures and runs after the light:
 *
 *   rgb  = lit · (0.9, 0.6, 0.5) + gold² · 1.7 · opacity
 *   gold = mix((1.9, 1.0, 0.3), (1.6, 0.4, 0.03), (1 - shadow) · facing)
 *          · (1 - max(1.3 · facing - 0.3, 0))
 *
 * where facing is how far the surface faces the camera and shadow is the
 * shadow map's light (1 in full light), so the glow is yellow gold towards
 * the silhouette and gone where the surface faces the camera. 1.7 is the
 * spec constant rogue_golden_weapon_static; without it the glow pulses
 * between 0.1 and 1.7 times. glTF has no colour by view angle, so the
 * golden copy is the skin's model unchanged with every material marked
 * `extras.golden`, and the site's viewer draws the branch itself
 * (apps/web/src/components/game/game-light.ts).
 */

/** Marks every material of the model as the golden variant. */
export function applyGolden(doc: Document): void {
	for (const material of doc.getRoot().listMaterials()) {
		material.setExtras({ ...material.getExtras(), golden: true });
	}
}
