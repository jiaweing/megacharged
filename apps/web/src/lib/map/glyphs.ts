import { assetUrl } from "@/lib/asset";
import { getUiArt } from "@/lib/game-api";

import type { Category, Glyph } from "./model";

/**
 * The signs of the game's own map legend, as the art API serves them. Server
 * components only.
 */

/**
 * Names of the legend signs that fit each category, best first. The API lists
 * them as "glyph-<name>".
 */
const GLYPH_NAMES: Record<Category, string[]> = {
	boss: ["boss"],
	campaignBoss: ["boss"],
	chaosFog: ["event-chaos-monsters", "encounter-all"],
	chest: ["chest"],
	event: ["event-moco", "event-more-monsters"],
	landmark: ["npc", "bonfire"],
	monster: ["event-more-monsters", "encounter-all"],
	quest: ["encounter-quest"],
	rift: ["passage"],
	travel: ["teleport"],
};

/** Signs the game draws in one flat colour; these take the ink of their category. */
const ONE_COLOUR = new Set(["bonfire", "boss", "chest", "npc", "teleport"]);
const GLYPH_PREFIX = /^glyph-/;
const TTL_MS = 300_000;

export interface Glyphs {
	byCategory: Partial<Record<Category, Glyph>>;
	byName: Map<string, Glyph>;
}

let cache: { at: number; value: Glyphs } | undefined;

/** One sign per category the API has one for, and every sign by name. Kept for five minutes. */
export async function getGlyphs(): Promise<Glyphs> {
	if (cache && Date.now() - cache.at < TTL_MS) {
		return cache.value;
	}
	const byName = new Map<string, Glyph>();
	for (const item of await getUiArt()) {
		const url = item.urls["64"] || Object.values(item.urls)[0];
		if (item.group === "glyph" && url) {
			const name = item.name.replace(GLYPH_PREFIX, "");
			byName.set(name, { tint: ONE_COLOUR.has(name), url: assetUrl(url) });
		}
	}
	const byCategory: Partial<Record<Category, Glyph>> = {};
	for (const [cat, names] of Object.entries(GLYPH_NAMES) as [
		Category,
		string[],
	][]) {
		const hit = names.find((name) => byName.has(name));
		if (hit) {
			byCategory[cat] = byName.get(hit);
		}
	}
	const value = { byCategory, byName };
	// An empty answer means the API had no art yet; ask again next time.
	if (byName.size > 0) {
		cache = { at: Date.now(), value };
	}
	return value;
}
