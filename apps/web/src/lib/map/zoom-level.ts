/**
 * The zoom levels of the map. Everything the map works out from the zoom
 * (zone outlines, count bubbles, stacks, where the names go, the pin size) is
 * worked out per level, a few times per doubling, never per frame: within a
 * level the map only scales its moving layer, so a pan or a pinch never
 * relays anything out.
 */

/** Zoom levels per doubling of the zoom. */
export const LEVELS_PER_OCTAVE = 4;
/** Levels are clamped to this range; a tile is 1/16 px to 128 px on screen. */
const MIN_LEVEL = -16;
const MAX_LEVEL = 28;

/** World pixels per tile at scale 1 (the map's moving layer). */
export const UNIT = 8;
/** Closest zoom, in screen pixels per tile. */
export const MAX_TILE_PX = 72;

/** The level of a zoom, in screen pixels per tile. Steps at 1, 1.19, 1.41, 1.68, 2 and so on. */
export function zoomLevel(tilePx: number): number {
	if (!(tilePx > 0 && Number.isFinite(tilePx))) {
		return MIN_LEVEL;
	}
	const level = Math.floor(Math.log2(tilePx) * LEVELS_PER_OCTAVE);
	return Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, level));
}

/** The smallest zoom of a level, in screen pixels per tile. */
export const levelTilePx = (level: number): number =>
	2 ** (level / LEVELS_PER_OCTAVE);

/** The zooms a level spans, in screen pixels per tile: from `lo` up to, not including, `hi`. */
export const levelRange = (level: number): { hi: number; lo: number } => ({
	hi: levelTilePx(level + 1),
	lo: levelTilePx(level),
});

/** The level of the closest zoom the map allows. */
export const MAX_ZOOM_LEVEL = zoomLevel(MAX_TILE_PX);

/**
 * Detail of the pins, from far to near (the map's `data-lod`). Each starts on
 * a level, so the pin size never changes inside a level:
 * - "far tiny" below 2^(7/4) = 3.4 px per tile (a whole large area on a phone),
 * - "far" below 2^(11/4) = 6.7 px,
 * - "mid" below 2^(15/4) = 13.5 px,
 * - "near" from there in.
 */
export type Lod = "far tiny" | "far" | "mid" | "near";
const LOD_TINY_LEVEL = 7;
const LOD_FAR_LEVEL = 11;
const LOD_NEAR_LEVEL = 15;

export function lodOf(level: number): Lod {
	if (level < LOD_TINY_LEVEL) {
		return "far tiny";
	}
	if (level < LOD_FAR_LEVEL) {
		return "far";
	}
	return level < LOD_NEAR_LEVEL ? "mid" : "near";
}

/**
 * How much bigger or smaller pins are drawn at each detail, the `--pin-k` of
 * packages/ui map.css. Change both together.
 */
export const PIN_SCALE: Record<Lod, number> = {
	far: 0.86,
	"far tiny": 0.74,
	mid: 1,
	near: 1.18,
};

export const pinScale = (level: number): number => PIN_SCALE[lodOf(level)];
