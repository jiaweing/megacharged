import type { Ring } from "@mocodb/game-data/geometry/ring";
import { simplifyShape } from "@mocodb/game-data/geometry/simplify";

import type { StageZone } from "./model";

/**
 * Pure helpers of the zone layer (components/map/zone-layer.tsx): which
 * outline detail fits a zoom, the SVG path of a shape, and whether a zone's
 * name fits inside it. The browser runs them only when the zoom level
 * changes, a few times per doubling, never per frame.
 */

/** Zoom levels per doubling of the zoom. */
export const ZONE_LEVELS_PER_OCTAVE = 4;
/** How far a simplified outline may stray from the real one, in screen pixels. */
export const ZONE_TOLERANCE_PX = 0.6;
/** Levels are clamped to this range; a tile is 1/16 px to 128 px on screen. */
const MIN_LEVEL = -16;
const MAX_LEVEL = 28;

/** The zone level of a zoom, in screen pixels per tile. Steps at 1, 1.19, 1.41, 1.68, 2 and so on. */
export function zoneLevel(tilePx: number): number {
	if (!(tilePx > 0 && Number.isFinite(tilePx))) {
		return MIN_LEVEL;
	}
	const level = Math.floor(Math.log2(tilePx) * ZONE_LEVELS_PER_OCTAVE);
	return Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, level));
}

/** The smallest zoom of a level, in screen pixels per tile. */
export const levelTilePx = (level: number): number =>
	2 ** (level / ZONE_LEVELS_PER_OCTAVE);

/**
 * How far an outline may be simplified at a level, in tiles. Taken at the
 * smallest zoom of the level, so on screen it never strays more than
 * ZONE_TOLERANCE_PX.
 */
export const zoneTolerance = (level: number): number =>
	ZONE_TOLERANCE_PX / levelTilePx(level);

const num = (value: number): string => String(Math.round(value * 100) / 100);

/** SVG path data of rings in tiles: one closed sub-path per ring. */
export function ringsPath(rings: Ring[]): string {
	const parts: string[] = [];
	for (const ring of rings) {
		const points: string[] = [];
		for (let i = 0; i + 1 < ring.length; i += 2) {
			points.push(`${num(ring[i] as number)} ${num(ring[i + 1] as number)}`);
		}
		if (points.length >= 3) {
			parts.push(`M${points.join("L")}Z`);
		}
	}
	return parts.join("");
}

/**
 * The path of a zone's outline at a zoom level, with no more points than the
 * screen can show. A piece too small to see at that zoom is left out; when
 * every piece is, the path is empty and the zone draws nothing until zoomed.
 */
export const zonePath = (zone: StageZone, level: number): string =>
	ringsPath(simplifyShape(zone.rings, zoneTolerance(level)));

/** Size of a zone label on screen, from the map's zone stylesheet. */
export const LABEL_FONT_PX = 11;
/** Average width of a capital of the label font, as a share of its size. */
const LABEL_CHAR_EM = 0.66;
const LABEL_PAD_PX = 10;

/** Width of a zone label on screen, in pixels, estimated from its length. */
export const labelWidthPx = (label: string): number =>
	label.length * LABEL_FONT_PX * LABEL_CHAR_EM + LABEL_PAD_PX;

/**
 * Does a zone's name fit inside it at this zoom? The label sits on the zone's
 * label point, and the room around that point is a circle of `room` tiles.
 * The label is shown when it fits that circle across, so it never spills
 * over the zone's edge onto the next one.
 */
export function labelFits(
	zone: Pick<StageZone, "room">,
	label: string,
	tilePx: number
): boolean {
	const across = zone.room * 2 * tilePx;
	const height = LABEL_FONT_PX + 6;
	return across >= labelWidthPx(label) && across >= height * 2;
}
