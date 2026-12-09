import type { Point, Ring } from "@mocodb/game-data/geometry/ring";

import type { StageZone } from "./model";

/**
 * How a point of an area's own map lands on its campaign's story map: moved
 * to the area's place on the campaign layout, scaled to the size the layout
 * draws it at, and turned half round with the whole story map.
 *
 * Why the turn: the campaign layout (CampaignAreaPlacement) and each area's
 * own tile grid share one frame, x right and y down, as the import reads the
 * game files (tools/extract/MAP-DATA.md, "Campaign layout"). In that frame
 * every teleport link of 14.4.0 joins two gates 2.8 to 40.3 tiles apart; an
 * area turned or mirrored on its own would put its gates far from its
 * neighbours'. So the layout and the areas turn together, as one picture.
 * Drawn that way, Landing Zone sits at the top and Cave of Spirits at the
 * bottom, while the game's own campaign map shows Landing Zone at the bottom
 * and Cave of Spirits at the top: the game looks at its campaign from the
 * other side. A half turn of the whole story map (not a mirror, which would
 * show each area's ground the wrong way round) matches the game.
 *
 * This is the one place the turn is made. Every point of the story map, its
 * pins, zones, outlines, name spots, gates and routes, goes through a Shift,
 * so all of them agree, and labels stay upright because the data turns and
 * the page does not. Only raster pictures (an area's map art and ground mask)
 * cannot be turned as data; their place says `turned` and they are drawn a
 * half turn round in their box.
 */
export const STORY_TURNED = true;

/** A box in tiles: left, top, width, height. */
export interface Box {
	height: number;
	width: number;
	x: number;
	y: number;
}

/** Edges of the frame a half turn goes round: the turn keeps the frame where it is. */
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

/** A box turned half round the middle of its frame: the same size, at the opposite side. */
export const turnBox = <T extends Box>(frame: Frame, box: T): T => ({
	...box,
	x: frame.x0 + frame.x1 - box.x - box.width,
	y: frame.y0 + frame.y1 - box.y - box.height,
});

/**
 * Boxes laid out as one story map (a campaign's stops on the atlas), turned
 * half round their own frame when the story map is, each marked `turned` so
 * its pictures are drawn turned in it.
 */
export function turnBoxes<T extends Box>(
	boxes: readonly T[],
	turned = STORY_TURNED
): (T & { turned?: true })[] {
	if (!turned || boxes.length === 0) {
		return [...boxes];
	}
	const frame = frameOf(boxes);
	return boxes.map((box) => ({ ...turnBox(frame, box), turned: true }));
}

/**
 * Moves, scales and turns a point of an area map onto the story map:
 * `x' = ox + x * sx`, `y' = oy + y * sy`. The scales are negative on a
 * turned map, so one formula serves both.
 */
export interface Shift {
	ox: number;
	oy: number;
	sx: number;
	sy: number;
}

/**
 * The shift of one area: from its own map of `size` tiles to `place`, its box
 * on the story map before the turn. Turned, the area's top left corner goes
 * to the bottom right of the box turned round `frame`, the story map's box.
 */
export function partShift(
	place: Box,
	size: { height: number; width: number },
	frame: Frame,
	turned = STORY_TURNED
): Shift {
	const sx = place.width / size.width;
	const sy = place.height / size.height;
	if (!turned) {
		return { ox: place.x, oy: place.y, sx, sy };
	}
	return {
		ox: frame.x0 + frame.x1 - place.x,
		oy: frame.y0 + frame.y1 - place.y,
		sx: -sx,
		sy: -sy,
	};
}

export const shiftPoint = ({ ox, oy, sx, sy }: Shift, p: Point): Point => ({
	x: ox + p.x * sx,
	y: oy + p.y * sy,
});

export const shiftRing = ({ ox, oy, sx, sy }: Shift, ring: Ring): Ring =>
	ring.map((value, i) => (i % 2 === 0 ? ox + value * sx : oy + value * sy));

/** A box given as min x, min y, max x, max y, shifted: still min first, turned or not. */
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

/** A zone's shape shifted onto the story map, like its area's markers. */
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
