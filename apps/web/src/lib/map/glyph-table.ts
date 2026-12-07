import type { UiArtItem } from "@mocodb/game-data/art";
import type { EntityKind } from "@mocodb/game-data/kinds";

import { assetUrl } from "@/lib/asset";

import { categorySigns, KIND_TYPE, signOf } from "./marker-types";
import type { Category, Glyph } from "./model";

/**
 * The signs of the game's own map legend from the art API's UI list, for
 * the server (glyphs.ts) and the browser alike. Which sign stands for which
 * marker type is decided in ./marker-types.ts only.
 */

/**
 * Signs the game draws in one flat white; these take the ink of their
 * category. The locked signs are black in the game and stay so, so they read
 * as shut next to the open ones.
 */
const ONE_COLOUR = new Set(["bonfire", "boss", "chest", "npc", "teleport"]);
const GLYPH_PREFIX = /^glyph-/;

/** What a sign needs of one item of GET /api/art/ui (UiArtItem). */
type UiSign = Pick<UiArtItem, "name" | "urls"> & { group: string };

export interface Glyphs {
	/** The sign of each category row. */
	byCategory: Partial<Record<Category, Glyph>>;
	byName: Map<string, Glyph>;
}

export type KindGlyphs = Partial<Record<EntityKind, Glyph>>;

/** Every sign by name, and the sign of each category row. */
export function glyphsOf(items: UiSign[]): Glyphs {
	const byName = new Map<string, Glyph>();
	for (const item of items) {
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
	return { byCategory: categorySigns(byName), byName };
}

/** The map signs of the record kinds that have one, for records without an icon. */
export function kindGlyphsOf(byName: Map<string, Glyph>): KindGlyphs {
	const value: KindGlyphs = {};
	for (const [kind, type] of Object.entries(KIND_TYPE)) {
		value[kind as EntityKind] = signOf(type, byName);
	}
	return value;
}
