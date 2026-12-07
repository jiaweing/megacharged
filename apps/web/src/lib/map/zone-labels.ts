import {
	distanceToShape,
	type Ring,
	ringsBox,
} from "@mocodb/game-data/geometry/ring";

import { LABEL_FONT_PX, labelFits, labelWidthPx } from "./zone-render";

/**
 * Where the zone names go (components/map/zone-layer.tsx). A name sits on its
 * zone's label point; when a pin or a name already placed covers that spot,
 * it takes the nearest clear spot inside the zone, and when the zone has none
 * it is left out at that zoom. Picked zones go first, then the biggest zones,
 * so the names that matter most are the ones that stay. Pure: the layer runs
 * it only when the zoom level, the pins or the pick change.
 */

/** Half the screen size of a pin or a count bubble, plus a small gap. */
export const PIN_CLEAR_PX = 22;
/** Height of a zone name on screen, padding included. */
export const LABEL_HEIGHT_PX = Math.ceil(LABEL_FONT_PX * 1.1) + 4;
/** Space kept between two names, in screen pixels. */
const LABEL_GAP_PX = 4;
/** Most spots tried per zone, nearest to its label point first. */
const MAX_SPOTS = 600;
/** Side of a bucket of the pin index, in screen pixels. */
const CELL_PX = 64;

export interface LabelCandidate {
	/** Circle zones: centre and radius in tiles. */
	circle?: { r: number; x: number; y: number };
	id: string;
	label: string;
	/** Picked or picked out: always named, on the clearest of its spots. */
	must?: boolean;
	/** Outline in tiles, to find other spots inside the zone. */
	rings?: Ring[];
	/** Room around the label point, in tiles (StageZone.room). */
	room: number;
	/** Label point in tiles. */
	x: number;
	y: number;
}

/** Something drawn over the zones that a name must not hide under, in tiles. */
export interface LabelObstacle {
	x: number;
	y: number;
}

/** A name's place in tiles. */
export interface LabelSpot {
	x: number;
	y: number;
}

interface Box {
	hh: number;
	hw: number;
	x: number;
	y: number;
}

/** Pins bucketed by screen cell, so a name only looks at the pins near it. */
class PinIndex {
	private readonly cells = new Map<string, LabelObstacle[]>();

	constructor(pins: readonly LabelObstacle[], tilePx: number) {
		for (const pin of pins) {
			const at = { x: pin.x * tilePx, y: pin.y * tilePx };
			const key = `${Math.floor(at.x / CELL_PX)}:${Math.floor(at.y / CELL_PX)}`;
			const cell = this.cells.get(key);
			if (cell) {
				cell.push(at);
			} else {
				this.cells.set(key, [at]);
			}
		}
	}

	/** Does a name's box (screen pixels) reach into the circle of a pin? */
	hits(box: Box): boolean {
		const reach = PIN_CLEAR_PX;
		const x0 = Math.floor((box.x - box.hw - reach) / CELL_PX);
		const x1 = Math.floor((box.x + box.hw + reach) / CELL_PX);
		const y0 = Math.floor((box.y - box.hh - reach) / CELL_PX);
		const y1 = Math.floor((box.y + box.hh + reach) / CELL_PX);
		for (let cx = x0; cx <= x1; cx += 1) {
			for (let cy = y0; cy <= y1; cy += 1) {
				for (const pin of this.cells.get(`${cx}:${cy}`) ?? []) {
					const dx = Math.max(Math.abs(box.x - pin.x) - box.hw, 0);
					const dy = Math.max(Math.abs(box.y - pin.y) - box.hh, 0);
					if (dx * dx + dy * dy < reach * reach) {
						return true;
					}
				}
			}
		}
		return false;
	}
}

const hitsBox = (a: Box, b: Box): boolean =>
	Math.abs(a.x - b.x) < a.hw + b.hw + LABEL_GAP_PX &&
	Math.abs(a.y - b.y) < a.hh + b.hh + LABEL_GAP_PX;

/** Distance from a point (tiles) to the zone's edge in tiles: above 0 inside. */
function edgeDistance(zone: LabelCandidate, x: number, y: number): number {
	if (zone.circle) {
		return zone.circle.r - Math.hypot(x - zone.circle.x, y - zone.circle.y);
	}
	return zone.rings?.length
		? distanceToShape({ x, y }, zone.rings)
		: Number.NEGATIVE_INFINITY;
}

/** Spots other than the label point, in screen pixels, nearest first. */
function otherSpots(zone: LabelCandidate, tilePx: number, hw: number) {
	const box = zone.circle
		? {
				maxX: zone.circle.x + zone.circle.r,
				maxY: zone.circle.y + zone.circle.r,
				minX: zone.circle.x - zone.circle.r,
				minY: zone.circle.y - zone.circle.r,
			}
		: ringsBox(zone.rings ?? []);
	if (!box) {
		return [];
	}
	const x = zone.x * tilePx;
	const y = zone.y * tilePx;
	let stepX = Math.max(hw, 12);
	let stepY = LABEL_HEIGHT_PX + LABEL_GAP_PX;
	const w = (box.maxX - box.minX) * tilePx;
	const h = (box.maxY - box.minY) * tilePx;
	const grow = Math.sqrt(((w / stepX) * (h / stepY)) / MAX_SPOTS);
	if (grow > 1) {
		stepX *= grow;
		stepY *= grow;
	}
	const spots: { d: number; x: number; y: number }[] = [];
	const i0 = Math.ceil((box.minX * tilePx - x) / stepX);
	const i1 = Math.floor((box.maxX * tilePx - x) / stepX);
	const j0 = Math.ceil((box.minY * tilePx - y) / stepY);
	const j1 = Math.floor((box.maxY * tilePx - y) / stepY);
	for (let i = i0; i <= i1; i += 1) {
		for (let j = j0; j <= j1; j += 1) {
			if (i !== 0 || j !== 0) {
				const sx = i * stepX;
				const sy = j * stepY;
				spots.push({ d: sx * sx + sy * sy, x: x + sx, y: y + sy });
			}
		}
	}
	return spots.sort((a, b) => a.d - b.d);
}

/** Is a name centred on this spot (screen pixels) inside its zone? */
function fitsInside(zone: LabelCandidate, box: Box, tilePx: number): boolean {
	const x = box.x / tilePx;
	const y = box.y / tilePx;
	const ends = (box.hw * 0.8) / tilePx;
	return (
		edgeDistance(zone, x, y) * tilePx >= box.hh + 1 &&
		edgeDistance(zone, x - ends, y) > 0 &&
		edgeDistance(zone, x + ends, y) > 0
	);
}

/**
 * Places the zone names at a zoom of `tilePx` screen pixels per tile. Returns
 * the place of each name shown, by id; a name left out has none.
 */
export function placeLabels(
	candidates: readonly LabelCandidate[],
	obstacles: readonly LabelObstacle[],
	tilePx: number
): Map<string, LabelSpot> {
	const placed = new Map<string, LabelSpot>();
	if (!(tilePx > 0)) {
		return placed;
	}
	const order = candidates
		.filter((c) => c.must || labelFits(c, c.label, tilePx))
		.sort(
			(a, b) =>
				Number(Boolean(b.must)) - Number(Boolean(a.must)) || b.room - a.room
		);
	const pins = new PinIndex(obstacles, tilePx);
	const boxes: Box[] = [];
	const hh = LABEL_HEIGHT_PX / 2;
	const clear = (box: Box) =>
		!(boxes.some((other) => hitsBox(box, other)) || pins.hits(box));
	for (const zone of order) {
		const hw = labelWidthPx(zone.label) / 2;
		let spot: Box | undefined = {
			hh,
			hw,
			x: zone.x * tilePx,
			y: zone.y * tilePx,
		};
		if (!clear(spot)) {
			const home = spot;
			spot = undefined;
			for (const other of otherSpots(zone, tilePx, hw)) {
				const box = { hh, hw, x: other.x, y: other.y };
				if (clear(box) && fitsInside(zone, box, tilePx)) {
					spot = box;
					break;
				}
			}
			if (!spot && zone.must) {
				spot = home;
			}
		}
		if (spot) {
			boxes.push(spot);
			placed.set(zone.id, { x: spot.x / tilePx, y: spot.y / tilePx });
		}
	}
	return placed;
}
