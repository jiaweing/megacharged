import type { Ring } from "@mocodb/game-data/geometry/ring";
import { simplifyShape } from "@mocodb/game-data/geometry/simplify";

import { outerRings } from "./area-field";
import { ZONE_NAME } from "./label-measure";
import type { StageZone } from "./model";
import { levelTilePx } from "./zoom-level";

/**
 * Pure helpers of the zone layer (components/map/zone-layer.tsx): which
 * outline detail fits a zoom level (./zoom-level.ts), the SVG path of a
 * shape, and whether a zone's name fits inside it. The browser runs them only
 * when the zoom level changes, a few times per doubling, never per frame.
 */

/** How far a simplified outline may stray from the real one, in screen pixels. */
export const ZONE_TOLERANCE_PX = 0.6;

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

/**
 * The outline of a story map area at a zoom level: the outer edge of its
 * ground (walls between its paths stay inside the area), simplified like a
 * zone's. Empty when the area is too small to see at that zoom.
 */
export const areaOutlinePath = (rings: Ring[], level: number): string =>
	ringsPath(simplifyShape(outerRings(rings), zoneTolerance(level)));

/**
 * Does a zone's name fit inside it at this zoom? The name sits on the zone's
 * label point, and the room around that point is a circle of `room` tiles.
 * The name is shown when it fits that circle across, so it never spills over
 * the zone's edge onto the next one. `width` is the name's box in screen
 * pixels (./label-measure.ts).
 */
export function labelFits(
	zone: Pick<StageZone, "room">,
	width: number,
	tilePx: number
): boolean {
	const across = zone.room * 2 * tilePx;
	return across >= width && across >= ZONE_NAME.height * 2;
}
