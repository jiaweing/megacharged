import type { Category } from "./model";
import { pinScale } from "./zoom-level";

/**
 * Screen sizes of what the map draws over the ground, in pixels, as
 * packages/ui map.css draws them. Stacks and names are worked out from these,
 * so a change of a size there needs the same change here.
 */

/** `--pin` of each category's pins (map.css .moco-pin). */
export const PIN_PX: Record<Category, number> = {
	boss: 52,
	campaignBoss: 52,
	chaosFog: 36,
	chest: 32,
	event: 36,
	fogArea: 36,
	friendly: 36,
	landmark: 30,
	monster: 36,
	quest: 32,
	questArea: 36,
	rift: 42,
	safeArea: 36,
	travel: 32,
};

/** `--pin-k` of the picked pin (map.css .moco-pin[aria-pressed="true"]). */
export const PICKED_PIN_K = 1.3;

/** The "+N" badge on a stack or pile: its size and how far its centre sits right of and above the pin's. */
export const BADGE_PX = 24;
export const BADGE_OFFSET_PX = 17;

/** Screen size of a pin at a zoom level. */
export const pinPx = (cat: Category, level: number, picked = false): number =>
	PIN_PX[cat] * (picked ? PICKED_PIN_K : pinScale(level));

/** `--size` of a count bubble of `count` markers (map.css .moco-cluster), before the zoom's pin scale. */
export const bubbleBasePx = (count: number): number =>
	Math.round(30 + 6 * Math.log10(Math.max(1, count)));

/** Screen size of a count bubble of `count` markers at a zoom level. */
export const bubblePx = (count: number, level: number): number =>
	bubbleBasePx(count) * pinScale(level);

/** Screen size and offset of the "+N" badge at a zoom level. */
export const badgeOf = (level: number): { offset: number; size: number } => {
	const k = pinScale(level);
	return { offset: BADGE_OFFSET_PX * k, size: BADGE_PX * k };
};
