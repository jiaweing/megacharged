import {
	distanceToShape,
	type Ring,
	ringsBox,
} from "@mocodb/game-data/geometry/ring";
import { ZONE_NAME } from "./label-measure";
import type { LabelItem, LabelSpot } from "./label-place";
import { labelFits } from "./zone-render";

/**
 * Where a zone's name may go (components/map/zone-layer.tsx draws it): on its
 * label point, else on the nearest spot inside the zone where the whole name
 * fits. The shared placement (./label-place.ts) takes the first of these that
 * no pin and no other name covers. Pure.
 */

/** Most spots tried per zone, nearest to its label point first. */
const MAX_SPOTS = 600;
/** Space between two tried spots, in screen pixels, at least. */
const MIN_STEP_PX = 12;

export interface ZoneLabelInput {
	/** Circle zones: centre and radius in tiles. */
	circle?: { r: number; x: number; y: number };
	id: string;
	/** Picked or picked out: always named. */
	must?: boolean;
	rank: number;
	/** Outline in tiles, to find other spots inside the zone. */
	rings?: Ring[];
	/** Room around the label point, in tiles. */
	room: number;
	/** Width of the name's box, screen pixels. */
	width: number;
	/** Label point in tiles. */
	x: number;
	y: number;
}

/** Distance from a point (tiles) to the zone's edge in tiles: above 0 inside. */
function edgeDistance(zone: ZoneLabelInput, x: number, y: number): number {
	if (zone.circle) {
		return zone.circle.r - Math.hypot(x - zone.circle.x, y - zone.circle.y);
	}
	return zone.rings?.length
		? distanceToShape({ x, y }, zone.rings)
		: Number.NEGATIVE_INFINITY;
}

/** Is a name centred on this spot (tiles) inside its zone at `tilePx`? */
function fitsInside(
	zone: ZoneLabelInput,
	x: number,
	y: number,
	tilePx: number
): boolean {
	const ends = (zone.width * 0.4) / tilePx;
	return (
		edgeDistance(zone, x, y) * tilePx >= ZONE_NAME.height / 2 + 1 &&
		edgeDistance(zone, x - ends, y) > 0 &&
		edgeDistance(zone, x + ends, y) > 0
	);
}

const spotAt = (
	zone: ZoneLabelInput,
	x: number,
	y: number,
	side: string
): LabelSpot => ({
	dx: 0,
	dy: 0,
	hh: ZONE_NAME.height / 2,
	hw: zone.width / 2,
	side,
	x,
	y,
});

/** Spots inside the zone other than the label point, nearest first. */
function* otherSpots(
	zone: ZoneLabelInput,
	tilePx: number
): Iterable<LabelSpot> {
	const box = zone.circle
		? {
				maxX: zone.circle.x + zone.circle.r,
				maxY: zone.circle.y + zone.circle.r,
				minX: zone.circle.x - zone.circle.r,
				minY: zone.circle.y - zone.circle.r,
			}
		: ringsBox(zone.rings ?? []);
	if (!box) {
		return;
	}
	let stepX = Math.max(zone.width / 2, MIN_STEP_PX) / tilePx;
	let stepY = (ZONE_NAME.height + 4) / tilePx;
	const grow = Math.sqrt(
		(((box.maxX - box.minX) / stepX) * ((box.maxY - box.minY) / stepY)) /
			MAX_SPOTS
	);
	if (grow > 1) {
		stepX *= grow;
		stepY *= grow;
	}
	const spots: { d: number; x: number; y: number }[] = [];
	const i0 = Math.ceil((box.minX - zone.x) / stepX);
	const i1 = Math.floor((box.maxX - zone.x) / stepX);
	const j0 = Math.ceil((box.minY - zone.y) / stepY);
	const j1 = Math.floor((box.maxY - zone.y) / stepY);
	for (let i = i0; i <= i1; i += 1) {
		for (let j = j0; j <= j1; j += 1) {
			if (i !== 0 || j !== 0) {
				const sx = i * stepX;
				const sy = j * stepY;
				spots.push({ d: sx * sx + sy * sy, x: zone.x + sx, y: zone.y + sy });
			}
		}
	}
	spots.sort((a, b) => a.d - b.d);
	for (const spot of spots) {
		if (fitsInside(zone, spot.x, spot.y, tilePx)) {
			yield spotAt(zone, spot.x, spot.y, "inside");
		}
	}
}

/**
 * The name of a zone as a placement item for a level whose smallest zoom is
 * `tilePx`, or nothing when the name does not fit the zone at that zoom (a
 * picked zone is named anyway). A spot inside the zone at the smallest zoom
 * of a level is inside at every zoom of it, as the name only gets smaller in
 * tiles.
 */
export function zoneLabelItem(
	zone: ZoneLabelInput,
	tilePx: number
): LabelItem | undefined {
	if (!(zone.must || labelFits(zone, zone.width, tilePx))) {
		return;
	}
	return {
		id: `zone:${zone.id}`,
		must: zone.must,
		rank: zone.rank,
		*spots() {
			yield spotAt(zone, zone.x, zone.y, "point");
			yield* otherSpots(zone, tilePx);
		},
		weight: zone.room,
	};
}
