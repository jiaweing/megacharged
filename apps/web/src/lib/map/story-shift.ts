import type { Point, Ring } from "@mocodb/game-data/geometry/ring";

import type { Stage, StageZone } from "./model";

/**
 * How a point of the game's map data lands on the page: flipped top to
 * bottom, so the maps face the way the game shows them. On a story map each
 * point is also moved to its area's place on the campaign layout and scaled
 * to the size the layout draws it at.
 *
 * Why the flip: the campaign layout (CampaignAreaPlacement) and each area's
 * own tile grid share one frame, as the import reads the game files
 * (tools/extract/MAP-DATA.md, "Campaign layout"). In that frame every
 * teleport link of 14.4.0 joins two gates 2.8 to 40.3 tiles apart, so the
 * layout and the areas must flip together, as one picture. Read with y down,
 * that frame puts Landing Zone at the top left and Cave of Spirits at the
 * bottom right, while the game's own campaign map shows Landing Zone at the
 * bottom left and Cave of Spirits at the top right, with Hall of Idols on the
 * left: the game's y axis points up. A flip top to bottom of every map, the
 * story map and each area's own map alike, matches the game.
 *
 * This is the one place the flip is made. Every point of a map, its pins,
 * zones, outlines, name spots, gates and routes, goes through a Shift, so all
 * of them agree, and labels stay upright because the data flips and the page
 * does not. Only raster pictures (an area's map art and ground mask) cannot
 * be flipped as data; their ground says `flipped` and they are drawn flipped
 * in their box (`moco-ground-flipped`, `mapFlipClass`).
 */
export const MAP_FLIPPED = true;

/** Class that flips a raster picture of a map with the map's data. */
export const mapFlipClass = (flipped = MAP_FLIPPED): string | undefined =>
	flipped ? "-scale-y-100" : undefined;

/** A box in tiles: left, top, width, height. */
export interface Box {
	height: number;
	width: number;
	x: number;
	y: number;
}

/** Edges of the frame a flip goes round: the flip keeps the frame where it is. */
export interface Frame {
	x0: number;
	x1: number;
	y0: number;
	y1: number;
}

/** The frame round a set of boxes. */
export const frameOf = (boxes: readonly Box[]): Frame => ({
	x0: Math.min(...boxes.map((box) => box.x)),
	x1: Math.max(...boxes.map((box) => box.x + box.width)),
	y0: Math.min(...boxes.map((box) => box.y)),
	y1: Math.max(...boxes.map((box) => box.y + box.height)),
});

/** A box flipped top to bottom in its frame: the same size and left edge, at the opposite height. */
export const flipBox = <T extends Box>(frame: Frame, box: T): T => ({
	...box,
	y: frame.y0 + frame.y1 - box.y - box.height,
});

/**
 * Boxes laid out as one story map (a campaign's stops on the atlas), flipped
 * in their own frame when the maps are, each marked `flipped` so its
 * pictures are drawn flipped in it.
 */
export function flipBoxes<T extends Box>(
	boxes: readonly T[],
	flipped = MAP_FLIPPED
): (T & { flipped?: true })[] {
	if (!flipped || boxes.length === 0) {
		return [...boxes];
	}
	const frame = frameOf(boxes);
	return boxes.map((box) => ({ ...flipBox(frame, box), flipped: true }));
}

/**
 * Moves, scales and flips a point of an area map onto the page:
 * `x' = ox + x * sx`, `y' = oy + y * sy`. `sy` is negative on a flipped
 * map, so one formula serves both.
 */
export interface Shift {
	ox: number;
	oy: number;
	sx: number;
	sy: number;
}

/**
 * The shift of one area: from its own map of `size` tiles to `place`, its box
 * on the story map before the flip. Flipped, the area's top edge goes to the
 * bottom of the box flipped in `frame`, the story map's box.
 */
export function partShift(
	place: Box,
	size: { height: number; width: number },
	frame: Frame,
	flipped = MAP_FLIPPED
): Shift {
	const sx = place.width / size.width;
	const sy = place.height / size.height;
	if (!flipped) {
		return { ox: place.x, oy: place.y, sx, sy };
	}
	return {
		ox: place.x,
		oy: frame.y0 + frame.y1 - place.y,
		sx,
		sy: -sy,
	};
}

export const shiftPoint = ({ ox, oy, sx, sy }: Shift, p: Point): Point => ({
	x: ox + p.x * sx,
	y: oy + p.y * sy,
});

export const shiftRing = ({ ox, oy, sx, sy }: Shift, ring: Ring): Ring =>
	ring.map((value, i) => (i % 2 === 0 ? ox + value * sx : oy + value * sy));

/** A box given as min x, min y, max x, max y, shifted: still min first, flipped or not. */
export function shiftBounds(
	shift: Shift,
	[x0, y0, x1, y1]: readonly [number, number, number, number]
): [number, number, number, number] {
	const a = shiftPoint(shift, { x: x0, y: y0 });
	const b = shiftPoint(shift, { x: x1, y: y1 });
	return [
		Math.min(a.x, b.x),
		Math.min(a.y, b.y),
		Math.max(a.x, b.x),
		Math.max(a.y, b.y),
	];
}

/** A zone's shape shifted like its area's markers. */
export function shiftZone(shift: Shift, zone: StageZone): StageZone {
	const sx = Math.abs(shift.sx);
	const sy = Math.abs(shift.sy);
	return {
		circle: zone.circle
			? {
					r: (zone.circle.r * (sx + sy)) / 2,
					...shiftPoint(shift, zone.circle),
				}
			: undefined,
		kind: zone.kind,
		rings: zone.rings.map((ring) => shiftRing(shift, ring)),
		room: zone.room * Math.min(sx, sy),
	};
}

/**
 * One area's, rift's or dojo's own map flipped like its campaign's story
 * map, so an area looks the same opened on its own as on the story map.
 * Its markers and zones flip as data, its ground pictures say `flipped`.
 */
export function flipStage(stage: Stage, flipped = MAP_FLIPPED): Stage {
	if (!flipped) {
		return stage;
	}
	const shift = partShift(
		{ height: stage.height, width: stage.width, x: 0, y: 0 },
		stage,
		{ x0: 0, x1: stage.width, y0: 0, y1: stage.height },
		true
	);
	return {
		...stage,
		ground: { ...stage.ground, flipped: true },
		markers: stage.markers.map((marker) => ({
			...marker,
			...shiftPoint(shift, marker),
			bounds: marker.bounds ? shiftBounds(shift, marker.bounds) : undefined,
		})),
		zones: stage.zones.map((zone) => shiftZone(shift, zone)),
	};
}
