import { type AreaField, areaField, groundRoom, inHull } from "./area-field";
import { type Measure, PLATE_NAME } from "./label-measure";
import type { LabelSpot } from "./label-place";
import type { StagePlace } from "./model";

/**
 * Where an area's name plate may go on a story map: only on the area's own
 * ground (its traced outline, ./area-field.ts), nearest first to the spot
 * where the game itself writes the area's name (`nameSpot`, which the game
 * puts just beside the area), else to the area's label point. The whole plate
 * first, then the number alone. A spot holds for a zoom level: tested at the
 * level's smallest zoom, where the plate is biggest in tiles. An area without
 * an outline gets no plate: there is nothing to put it on. Pure.
 */

/** A plate's spot, with its form: number and name ("full"), or the number alone ("code"). */
export type PlateSpot = LabelSpot & { form: "code" | "full" };

/** A plate is a pill: 4 px padding round a 24 px number disc, then the name (map-labels.css). */
const PLATE_PAD_PX = 4;
const PLATE_CODE_PX = 24;
const PLATE_CODE_PAD_PX = 12;
const PLATE_GAP_PX = 6;
/** Half the plate's height, screen pixels. */
export const PLATE_HALF_HEIGHT_PX = PLATE_CODE_PX / 2 + PLATE_PAD_PX;

/** Share of the plate's half size that must lie inside the area's outline. */
const INSIDE_SHARE = 0.8;
/** Spots tried per area and level for a plate inside the outline: at most so many, so far apart on screen. */
const INSIDE_GRID = { max: 900, stepPx: 10 };
/** The same for a number whose centre only must be on the ground: a finer grid, so narrow paths are met. */
const CENTRE_GRID = { max: 2500, stepPx: 4 };
/**
 * Ground under a number's centre, screen pixels to the area's edge, that its
 * spots have first: on a far zoom a tile is under a pixel, and a centre on an
 * edge tile reads as off the area.
 */
const CENTRE_ROOM_PX = 3;

/** Widths of a plate in its two forms: number and name, or number alone. */
export function plateWidths(
	place: Pick<StagePlace, "code" | "name">,
	measure: Measure
): { code: number; full: number } {
	const codeStyle = { ...PLATE_NAME, pad: PLATE_CODE_PAD_PX };
	const disc = Math.max(PLATE_CODE_PX, measure(String(place.code), codeStyle));
	const code = disc + PLATE_PAD_PX * 2;
	return { code, full: code + PLATE_GAP_PX + measure(place.name, PLATE_NAME) };
}

/** Fields are built once per outline: places are the same objects while their stage is shown. */
const fields = new WeakMap<readonly number[][], AreaField | null>();

export function placeField(place: StagePlace): AreaField | undefined {
	const { outline } = place;
	if (!outline?.length) {
		return;
	}
	let field = fields.get(outline);
	if (field === undefined) {
		field = areaField(outline) ?? null;
		fields.set(outline, field);
	}
	return field ?? undefined;
}

/** Is a plate of half size `hw` by `hh` (tiles) centred here on the ground and inside the outline? */
function fits(
	field: AreaField,
	x: number,
	y: number,
	hw: number,
	hh: number
): boolean {
	const dx = hw * INSIDE_SHARE;
	const dy = hh * INSIDE_SHARE;
	return (
		groundRoom(field, x, y) > 0 &&
		inHull(field, x - dx, y) &&
		inHull(field, x + dx, y) &&
		inHull(field, x, y - dy) &&
		inHull(field, x, y + dy)
	);
}

/** Ground tiles of the field to try, nearest the anchor first, about `grid.stepPx` apart on screen. */
function groundSpots(
	field: AreaField,
	anchor: { x: number; y: number },
	tilePx: number,
	grid: { max: number; stepPx: number }
): { x: number; y: number }[] {
	let step = Math.max(1, grid.stepPx / tilePx);
	const count = (field.w / step) * (field.h / step);
	if (count > grid.max) {
		step *= Math.sqrt(count / grid.max);
	}
	const spots: { d: number; x: number; y: number }[] = [];
	for (let y = field.y0 + step / 2; y < field.y0 + field.h; y += step) {
		for (let x = field.x0 + step / 2; x < field.x0 + field.w; x += step) {
			// The middle of the tile the point is on, so the spot sits on the tile grid.
			const cx = Math.floor(x) + 0.5;
			const cy = Math.floor(y) + 0.5;
			if (groundRoom(field, cx, cy) > 0) {
				spots.push({
					d: (cx - anchor.x) ** 2 + (cy - anchor.y) ** 2,
					x: cx,
					y: cy,
				});
			}
		}
	}
	return spots.sort((a, b) => a.d - b.d);
}

const deepest = new WeakMap<AreaField, number>();

/** The most ground round any one tile of the area, tiles. */
function maxRoom(field: AreaField): number {
	let room = deepest.get(field);
	if (room === undefined) {
		room = 0;
		for (const edge of field.edge) {
			room = Math.max(room, edge);
		}
		deepest.set(field, room);
	}
	return room;
}

/** Where the plate goes first: the game's name spot, else the label point, else the outline's middle. */
function anchorOf(
	place: StagePlace,
	field: AreaField
): { x: number; y: number } {
	return (
		place.nameSpot ??
		place.label ?? { x: field.x0 + field.w / 2, y: field.y0 + field.h / 2 }
	);
}

/**
 * The spots of an area's plate at a level whose smallest zoom is `tilePx`,
 * all on the area's own ground and nearest the game's name spot first: the
 * whole plate inside the area's outline; else the number alone inside it;
 * else the number centred on any of its ground, for paths narrower than the
 * number at this zoom (side "centre").
 */
export function* plateSpots(
	place: StagePlace,
	measure: Measure,
	tilePx: number
): Iterable<PlateSpot> {
	const field = placeField(place);
	if (!(field && tilePx > 0)) {
		return;
	}
	const widths = plateWidths(place, measure);
	const hh = PLATE_HALF_HEIGHT_PX;
	const anchor = anchorOf(place, field);
	const inside = groundSpots(field, anchor, tilePx, INSIDE_GRID);
	for (const form of ["full", "code"] as const) {
		const hw = widths[form] / 2;
		for (const { x, y } of inside) {
			if (fits(field, x, y, hw / tilePx, hh / tilePx)) {
				yield { dx: 0, dy: 0, form, hh, hw, side: "ground", x, y };
			}
		}
	}
	yield* plateNumberSpots(place, measure, tilePx);
}

/**
 * The number of an area's plate centred on its ground, nearest the game's
 * name spot first (side "centre"), for paths narrower than the number: only
 * spots well inside the ground (CENTRE_ROOM_PX from its edge, or as deep as
 * the area goes), unless `edges`, which adds every other ground spot after
 * them. With edges, for the placement's cover pass (./label-items.ts) on a
 * far zoom where pins and counts cover all of a small area.
 */
export function* plateNumberSpots(
	place: StagePlace,
	measure: Measure,
	tilePx: number,
	edges = false
): Iterable<PlateSpot> {
	const field = placeField(place);
	if (!(field && tilePx > 0)) {
		return;
	}
	const hw = plateWidths(place, measure).code / 2;
	const hh = PLATE_HALF_HEIGHT_PX;
	const anchor = anchorOf(place, field);
	const spots = groundSpots(field, anchor, tilePx, CENTRE_GRID);
	const depth = Math.min(CENTRE_ROOM_PX / tilePx, maxRoom(field));
	const deep = (spot: { x: number; y: number }) =>
		groundRoom(field, spot.x, spot.y) >= depth;
	const order = edges
		? [...spots.filter(deep), ...spots.filter((spot) => !deep(spot))]
		: spots.filter(deep);
	for (const { x, y } of order) {
		yield { dx: 0, dy: 0, form: "code", hh, hw, side: "centre", x, y };
	}
}
