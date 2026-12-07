import { getUiArt } from "@/lib/game-api";

import {
	type Glyphs,
	glyphsOf,
	type KindGlyphs,
	kindGlyphsOf,
} from "./glyph-table";

/**
 * The signs of the game's own map legend, as the art API serves them, for
 * server components (glyph-table.ts builds them; the browser can use it too).
 */

export type { Glyphs, KindGlyphs } from "./glyph-table";

const TTL_MS = 300_000;

let cache: { at: number; value: Glyphs } | undefined;

/** Every sign by name, and the sign of each category row. Kept for five minutes. */
export async function getGlyphs(): Promise<Glyphs> {
	if (cache && Date.now() - cache.at < TTL_MS) {
		return cache.value;
	}
	const value = glyphsOf(await getUiArt());
	// An empty answer means the API had no art yet; ask again next time.
	if (value.byName.size > 0) {
		cache = { at: Date.now(), value };
	}
	return value;
}

/** The map signs of the record kinds that have one, for tiles of records without an icon. */
export async function getKindGlyphs(): Promise<KindGlyphs> {
	return kindGlyphsOf((await getGlyphs()).byName);
}
