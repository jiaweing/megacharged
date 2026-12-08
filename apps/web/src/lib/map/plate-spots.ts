import { type AreaField, areaField, groundRoom, inHull } from "./area-field";
import { type Measure, PLATE_NAME, PLATE_TAG } from "./label-measure";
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
/**
 * Grade of the number alone (LabelSpot.grade; the whole plate is 0): a whole
 * plate over a count is better than a number clear of everything.
 */
const CODE_GRADE = 1;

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
/** The same for a plate over its area's edge: fine enough to meet a small area's rim. */
const EDGE_GRID = { max: 900, stepPx: 4 };
/**
 * Ground under a number's centre, screen pixels to the area's edge, that its
 * spots have first: on a far zoom a tile is under a pixel, and a centre on an
 * edge tile reads as off the area.
 */
const CENTRE_ROOM_PX = 3;
/** The same for the anchor of a plate over its area's edge, which must get near the rim. */
const EDGE_ROOM_PX = 1.5;

/**
 * The number on an area's plate: its step in the story (the order a player
 * travels the areas in, campaign-story.ts in the extract), else the game's
 * area code. The code is the worlds json's own count, main maps first and
 * their part maps after (Temple Interior is 7 but the third area you reach),
 * so it does not read as a route.
 */
export const plateNumber = (
	place: Pick<StagePlace, "code" | "order">
): number => place.order ?? place.code;

/** The word a final area's plate adds after its name (map-labels.css .moco-story-tag). */
export const FINAL_TAG = "Final";

/** Widths of a plate in its two forms: number and name, or number alone. */
export function plateWidths(
	place: Pick<StagePlace, "code" | "name" | "order" | "role">,
	measure: Measure
): { code: number; full: number } {
	const codeStyle = { ...PLATE_NAME, pad: PLATE_CODE_PAD_PX };
	const disc = Math.max(
		PLATE_CODE_PX,
		measure(String(plateNumber(place)), codeStyle)
	);
	const code = disc + PLATE_PAD_PX * 2;
	const tag =
		place.role === "final"
			? PLATE_GAP_PX + measure(FINAL_TAG.toUpperCase(), PLATE_TAG)
			: 0;
	return {
		code,
		full: code + PLATE_GAP_PX + measure(place.name, PLATE_NAME) + tag,
	};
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

/** Points over a plate's box, 9 across and 3 down, tested against the outlines. */
const SAMPLES_X = 9;
const SAMPLES_Y = 3;
/**
 * Share of a plate over its own edge spot that may lie on another area's
 * outline: a corner at most. More reads as that neighbour's name
 * (Corrupt Spirit Chamber, a thin part map, read as the name of Tangled
 * Tunnels beside it).
 */
const MAX_ON_OTHERS = 0.15;
/**
 * Share of such a plate that may lie past the box round all the areas below
 * PAST_FREE_TILE_PX: under a pixel a tile the whole map fits only a phone,
 * which shows little past it. From there on a share past it only costs.
 */
const MAX_PAST = 0.2;
const PAST_FREE_TILE_PX = 1;
/** Costs this close count as equal, so the spot nearer the name spot wins. */
const COST_STEP = 0.05;

/** The story map's extent, tiles: the box round all its areas. */
interface Bounds {
	x0: number;
	x1: number;
	y0: number;
	y1: number;
}

/** The box round the areas (`places`, else the one field), which a plate over an edge stays inside. */
function boundsOf(places: readonly StagePlace[], field: AreaField): Bounds {
	if (places.length === 0) {
		return {
			x0: field.x0,
			x1: field.x0 + field.w,
			y0: field.y0,
			y1: field.y0 + field.h,
		};
	}
	return {
		x0: Math.min(...places.map((p) => p.x)),
		x1: Math.max(...places.map((p) => p.x + p.w)),
		y0: Math.min(...places.map((p) => p.y)),
		y1: Math.max(...places.map((p) => p.y + p.h)),
	};
}

/**
 * Shares of a plate's box outside its own area's outline, on other areas'
 * outlines, and past the box round all the areas (which the fit shows).
 */
function overlapOf(
	area: { bounds: Bounds; field: AreaField; others: readonly AreaField[] },
	x: number,
	y: number,
	hw: number,
	hh: number
): { off: number; others: number; past: number } {
	const { bounds, field, others } = area;
	let off = 0;
	let onOthers = 0;
	let past = 0;
	const near = others.filter(
		(o) =>
			o.x0 < x + hw &&
			o.x0 + o.w > x - hw &&
			o.y0 < y + hh &&
			o.y0 + o.h > y - hh
	);
	for (let j = 0; j < SAMPLES_Y; j += 1) {
		const sy = y - hh + ((j + 0.5) / SAMPLES_Y) * 2 * hh;
		for (let i = 0; i < SAMPLES_X; i += 1) {
			const sx = x - hw + ((i + 0.5) / SAMPLES_X) * 2 * hw;
			if (
				sx < bounds.x0 ||
				sx > bounds.x1 ||
				sy < bounds.y0 ||
				sy > bounds.y1
			) {
				past += 1;
			}
			if (!inHull(field, sx, sy)) {
				off += 1;
				if (near.some((o) => inHull(o, sx, sy))) {
					onOthers += 1;
				}
			}
		}
	}
	const n = SAMPLES_X * SAMPLES_Y;
	return { off: off / n, others: onOthers / n, past: past / n };
}

/** A spot of the plate's anchor with the plate's middle `dx` tiles to its right and `dy` down. */
interface EdgeSpot {
	dx: number;
	dy: number;
	x: number;
	y: number;
}

/**
 * Spots for the whole plate when it fits inside nowhere: its anchor on the
 * area's own ground, with the plate's middle there or its number there (the
 * name running on to the right), the plate level with it, above or below it
 * (`shifts`), least of the plate over the area's
 * edge first (a share over another area's ground or past the map's box
 * counts twice, over MAX_ON_OTHERS on other areas, or over MAX_PAST past
 * the box on a phone's zoom, rules it out), then
 * nearest the name spot (side "edge").
 */
function edgeSpots(
	area: { bounds: Bounds; field: AreaField; others: readonly AreaField[] },
	spots: readonly { x: number; y: number }[],
	size: {
		hh: number;
		hw: number;
		maxPast: number;
		shifts: readonly [number, number][];
	}
): EdgeSpot[] {
	const costed: (EdgeSpot & { cost: number; i: number })[] = [];
	spots.forEach(({ x, y }, i) => {
		for (const [dx, dy] of size.shifts) {
			const share = overlapOf(area, x + dx, y + dy, size.hw, size.hh);
			if (share.others <= MAX_ON_OTHERS && share.past <= size.maxPast) {
				const cost = Math.round(
					(share.off + share.others + share.past) / COST_STEP
				);
				costed.push({ cost, dx, dy, i, x, y });
			}
		}
	});
	return costed.sort((a, b) => a.cost - b.cost || a.i - b.i);
}

/**
 * The spots of an area's plate at a level whose smallest zoom is `tilePx`,
 * all with their middle on the area's own ground, nearest the game's name
 * spot first: the whole plate inside the area's outline (side "ground");
 * else the whole plate over the outline's edge by the least, its middle or
 * its number on the ground (side "edge", kept off the other areas,
 * `others`); else the number alone inside it;
 * else the number centred on its ground, for paths narrower than the
 * number at this zoom (side "centre").
 */
export function* plateSpots(
	place: StagePlace,
	measure: Measure,
	tilePx: number,
	others: readonly StagePlace[] = []
): Iterable<PlateSpot> {
	const field = placeField(place);
	if (!(field && tilePx > 0)) {
		return;
	}
	const widths = plateWidths(place, measure);
	const hh = PLATE_HALF_HEIGHT_PX;
	const anchor = anchorOf(place, field);
	const inside = groundSpots(field, anchor, tilePx, INSIDE_GRID);
	const hw = widths.full / 2;
	for (const { x, y } of inside) {
		if (fits(field, x, y, hw / tilePx, hh / tilePx)) {
			yield { dx: 0, dy: 0, form: "full", hh, hw, side: "ground", x, y };
		}
	}
	const otherFields = others.flatMap((other) => {
		const f = other === place ? undefined : placeField(other);
		return f ? [f] : [];
	});
	const code = widths.code / 2;
	// The plate's middle, its number, its left or its right end on the spot,
	// the plate level with it, above it or below it (the spot on its bottom or
	// top edge): a small area under its own boss keeps its name just beside
	// it. A share past the box round all the areas (which the fit shows)
	// counts against a spot like a share over another area.
	const shifts: [number, number][] = [];
	for (const dy of [0, -hh, hh]) {
		for (const dx of [0, hw - code, hw, -hw]) {
			shifts.push([dx / tilePx, dy / tilePx]);
		}
	}
	const size = {
		hh: hh / tilePx,
		hw: hw / tilePx,
		maxPast: tilePx < PAST_FREE_TILE_PX ? MAX_PAST : 1,
		shifts,
	};
	const area = { bounds: boundsOf(others, field), field, others: otherFields };
	// Anchors off the outermost tiles (EDGE_ROOM_PX): on a far zoom an anchor
	// on an edge tile reads as off the area.
	const depth = Math.min(EDGE_ROOM_PX / tilePx, maxRoom(field));
	const rim = groundSpots(field, anchor, tilePx, EDGE_GRID).filter(
		(spot) => groundRoom(field, spot.x, spot.y) >= depth
	);
	for (const spot of edgeSpots(area, rim, size)) {
		const { x, y } = spot;
		const [dx, dy] = [spot.dx * tilePx, spot.dy * tilePx];
		yield { dx, dy, form: "full", hh, hw, side: "edge", x, y };
	}
	for (const { x, y } of inside) {
		if (fits(field, x, y, code / tilePx, hh / tilePx)) {
			yield {
				dx: 0,
				dy: 0,
				form: "code",
				grade: CODE_GRADE,
				hh,
				hw: code,
				side: "ground",
				x,
				y,
			};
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
		yield {
			dx: 0,
			dy: 0,
			form: "code",
			grade: CODE_GRADE,
			hh,
			hw,
			side: "centre",
			x,
			y,
		};
	}
}
