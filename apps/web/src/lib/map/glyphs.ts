import type { EntityKind } from "@mocodb/game-data/kinds";

import { assetUrl } from "@/lib/asset";
import { getUiArt } from "@/lib/game-api";

import { categorySigns, KIND_TYPE, signOf } from "./marker-types";
import type { Category, Glyph } from "./model";

/**
 * The signs of the game's own map legend, as the art API serves them. Which
 * sign stands for which marker type is decided in ./marker-types.ts only.
 * Server components only.
 */

/**
 * Signs the game draws in one flat white; these take the ink of their
 * category. The locked signs are black in the game and stay so, so they read
 * as shut next to the open ones.
 */
const ONE_COLOUR = new Set(["bonfire", "boss", "chest", "npc", "teleport"]);
const GLYPH_PREFIX = /^glyph-/;
const TTL_MS = 300_000;

export interface Glyphs {
	/** The sign of each category row. */
	byCategory: Partial<Record<Category, Glyph>>;
	byName: Map<string, Glyph>;
}

let cache: { at: number; value: Glyphs } | undefined;

/** Every sign by name, and the sign of each category row. Kept for five minutes. */
export async function getGlyphs(): Promise<Glyphs> {
	if (cache && Date.now() - cache.at < TTL_MS) {
		return cache.value;
	}
	const byName = new Map<string, Glyph>();
	for (const item of await getUiArt()) {
		const url = item.urls["64"] || Object.values(item.urls)[0];
		if (item.group === "glyph" && url) {
			const name = item.name.replace(GLYPH_PREFIX, "");
			byName.set(name, {
				name,
				tint: ONE_COLOUR.has(name),
				url: assetUrl(url),
			});
		}
	}
	const value = { byCategory: categorySigns(byName), byName };
	// An empty answer means the API had no art yet; ask again next time.
	if (byName.size > 0) {
		cache = { at: Date.now(), value };
	}
	return value;
}

export type KindGlyphs = Partial<Record<EntityKind, Glyph>>;

/** The map signs of the record kinds that have one, for tiles of records without an icon. */
export async function getKindGlyphs(): Promise<KindGlyphs> {
	const { byName } = await getGlyphs();
	const value: KindGlyphs = {};
	for (const [kind, type] of Object.entries(KIND_TYPE)) {
		value[kind as EntityKind] = signOf(type, byName);
	}
	return value;
}
