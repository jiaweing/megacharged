import type { StageMarker } from "@/lib/map/model";

import { UNIT } from "@/lib/map/zoom-level";

import {
	easeOut,
	FLY_MS,
	type Insets,
	PIN_SIZE_DRIFT,
	REVEAL_TILE_PX,
	type Transform,
} from "./stage-model";

/** Pure view maths of the map canvas (map-stage.tsx): which box to frame, where to fly. */

export interface TileBox {
	maxX: number;
	maxY: number;
	minX: number;
	minY: number;
}

/** The view that puts a tile box in the middle of the free screen space, zoomed in no further than `cap`. */
export function frameTransform(
	box: TileBox,
	cap: number,
	size: { h: number; w: number },
	pad: Insets
): Transform {
	const freeW = Math.max(120, size.w - pad.left - pad.right);
	const freeH = Math.max(120, size.h - pad.top - pad.bottom);
	const s = Math.min(
		cap,
		freeW / ((box.maxX - box.minX) * UNIT),
		freeH / ((box.maxY - box.minY) * UNIT)
	);
	const cx = ((box.minX + box.maxX) / 2) * UNIT;
	const cy = ((box.minY + box.maxY) / 2) * UNIT;
	return {
		s,
		tx: pad.left + freeW / 2 - cx * s,
		ty: pad.top + freeH / 2 - cy * s,
	};
}

/** Attribute of a panel over the map's bottom edge that the whole-area fit keeps clear (map-app.tsx). */
export const FIT_CLEAR = "data-map-fit-clear";

/** How near the canvas's bottom edge a panel's bottom must be to count as on it, screen pixels. */
const BOTTOM_SLACK_PX = 32;

/**
 * Insets that also keep the canvas's bottom edge clear of the panels on it
 * (`panels`, in the same screen pixels as `frame`): the bottom inset grows to
 * the top of the highest panel whose bottom sits on that edge.
 */
export function clearOfPanels(
	pad: Insets,
	frame: { bottom: number; top: number },
	panels: readonly { bottom: number; height: number; top: number }[]
): Insets {
	let { bottom } = pad;
	for (const panel of panels) {
		if (panel.height > 0 && panel.bottom >= frame.bottom - BOTTOM_SLACK_PX) {
			bottom = Math.max(bottom, frame.bottom - panel.top);
		}
	}
	return { ...pad, bottom: Math.min(bottom, (frame.bottom - frame.top) / 2) };
}

/**
 * Attribute of an island floating over the map, which every fit, zoom and
 * reveal keeps clear. Its value names the edge it sits on: "left" (the
 * legend panel), "right" (the route, the open record) or "top" (the top
 * bar); empty means "right".
 */
export const SIDE_CLEAR = "data-map-side-clear";

export type ClearSide = "left" | "right" | "top";

/** The edge an island's SIDE_CLEAR value names. */
export const clearSideOf = (value: string | null): ClearSide =>
	value === "left" || value === "top" ? value : "right";

/** An island may take this share of the canvas across its edge at most; a bigger one covers the map for a moment and moves nothing. */
const SIDE_MAX_SHARE = 0.6;

export interface SideIsland {
	bottom: number;
	height: number;
	left: number;
	right: number;
	side: ClearSide;
	top: number;
	width: number;
}

/**
 * Insets that also keep the canvas clear of the islands floating over it
 * (`islands`, in the same screen pixels as `frame`): each inset grows to the
 * inner edge of the islands on its edge. A hidden island and one that would
 * leave the map too little room (a phone's open route) do not count.
 */
export function clearOfSidePanels(
	pad: Insets,
	frame: { bottom: number; left: number; right: number; top: number },
	islands: readonly SideIsland[]
): Insets {
	const across = frame.right - frame.left;
	const down = frame.bottom - frame.top;
	let { left, right, top } = pad;
	for (const island of islands) {
		if (island.width <= 0 || island.height <= 0) {
			continue;
		}
		if (island.side === "left") {
			const taken = island.right - frame.left;
			if (taken <= across * SIDE_MAX_SHARE) {
				left = Math.max(left, taken);
			}
		} else if (island.side === "top") {
			const taken = island.bottom - frame.top;
			if (taken <= down * SIDE_MAX_SHARE) {
				top = Math.max(top, taken);
			}
		} else {
			const taken = frame.right - island.left;
			if (taken <= across * SIDE_MAX_SHARE) {
				right = Math.max(right, taken);
			}
		}
	}
	return left === pad.left && right === pad.right && top === pad.top
		? pad
		: { ...pad, left, right, top };
}

/** The part of the area on screen, in tiles. */
export function visibleBox(
	{ s, tx, ty }: Transform,
	size: { h: number; w: number }
): TileBox {
	const k = UNIT * s;
	return {
		maxX: (size.w - tx) / k,
		maxY: (size.h - ty) / k,
		minX: -tx / k,
		minY: -ty / k,
	};
}

/**
 * The box the map draws pins, counts and names in: what is on screen and
 * half a screen more on every side, so a pan of up to half a screen shows
 * nothing new before the map rests and draws again. Each pin drawn is
 * restyled at every zoom level (about 0.2 ms each on a mid phone), so the
 * margin is a trade of pan reach against the cost of a zoom step.
 */
export const DRAW_MARGIN = 0.5;

export function drawBox(visible: TileBox): TileBox {
	const w = (visible.maxX - visible.minX) * DRAW_MARGIN;
	const h = (visible.maxY - visible.minY) * DRAW_MARGIN;
	return {
		maxX: visible.maxX + w,
		maxY: visible.maxY + h,
		minX: visible.minX - w,
		minY: visible.minY - h,
	};
}

/** `inner` lies wholly inside `outer`. */
export const holds = (outer: TileBox, inner: TileBox): boolean =>
	inner.minX >= outer.minX &&
	inner.minY >= outer.minY &&
	inner.maxX <= outer.maxX &&
	inner.maxY <= outer.maxY;

/** The zoom has grown or shrunk by PIN_SIZE_DRIFT from another. */
export const drifted = (s: number, from: number): boolean =>
	s > from * PIN_SIZE_DRIFT || s < from / PIN_SIZE_DRIFT;

export interface Flight {
	from: Transform;
	/** When it took off, on the clock of performance.now(). */
	start: number;
	to: Transform;
}

/** Where a flight is at a time: `from` until it takes off, `to` itself once it has landed. */
export function flightAt({ from, start, to }: Flight, now: number): Transform {
	const t = (now - start) / FLY_MS;
	if (t >= 1) {
		return to;
	}
	const k = easeOut(Math.max(0, t));
	return {
		s: from.s + (to.s - from.s) * k,
		tx: from.tx + (to.tx - from.tx) * k,
		ty: from.ty + (to.ty - from.ty) * k,
	};
}

/**
 * A layout that shows at the time `at` is better made for the landing of the
 * flight than for where the flight is now: by then the map is so close that
 * the pins of the landing fit it, in size and in the box they are drawn in. A
 * fast device lays out on the way and gets here near the end; on a slow phone,
 * where one layout takes most of the flight, the first is the landing's.
 */
export function landsFirst(
	flight: Flight,
	at: number,
	size: { h: number; w: number }
): boolean {
	const then = flightAt(flight, at);
	return (
		!drifted(then.s, flight.to.s) &&
		holds(drawBox(visibleBox(flight.to, size)), visibleBox(then, size))
	);
}

/** The spot lies in the box (a missing box holds everything). */
export const inBox = (box: TileBox | undefined, x: number, y: number) =>
	!box || (x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY);

/** The box around the markers with these ids, in tiles, or undefined when none is on the map. */
export function markersBox(
	markers: readonly StageMarker[],
	ids: readonly string[]
): TileBox | undefined {
	const wanted = new Set(ids);
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const marker of markers) {
		if (wanted.has(marker.id)) {
			minX = Math.min(minX, marker.x);
			minY = Math.min(minY, marker.y);
			maxX = Math.max(maxX, marker.x);
			maxY = Math.max(maxY, marker.y);
		}
	}
	return Number.isFinite(minX) ? { maxX, maxY, minX, minY } : undefined;
}

/**
 * The view that brings a spot into the free screen space with `room` around
 * it (for its card): zoom towards it first, at least to REVEAL_TILE_PX, then
 * nudge it inside. Returns `current` when nothing has to move.
 */
export function revealTransform(
	spot: { x: number; y: number },
	current: Transform,
	size: { h: number; w: number },
	pad: Insets,
	room?: Partial<Insets>
): Transform {
	const top = pad.top + (room?.top ?? 24);
	const bottom = size.h - pad.bottom - (room?.bottom ?? 24);
	const left = pad.left + (room?.left ?? 24);
	const right = size.w - pad.right - (room?.right ?? 24);
	const s = Math.max(current.s, REVEAL_TILE_PX / UNIT);
	const k = s / current.s;
	const sx = spot.x * UNIT * current.s + current.tx;
	const sy = spot.y * UNIT * current.s + current.ty;
	let tx = sx - (sx - current.tx) * k;
	let ty = sy - (sy - current.ty) * k;
	const px = spot.x * UNIT * s + tx;
	const py = spot.y * UNIT * s + ty;
	if (left < right) {
		tx += Math.min(right, Math.max(left, px)) - px;
	}
	if (top < bottom) {
		ty += Math.min(bottom, Math.max(top, py)) - py;
	}
	return s === current.s && tx === current.tx && ty === current.ty
		? current
		: { s, tx, ty };
}
