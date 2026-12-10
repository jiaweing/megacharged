"use client";

import { type RefObject, useLayoutEffect, useRef, useState } from "react";

import type { StageMarker, ViewState } from "@/lib/map/model";
import { lodOf, MAX_TILE_PX, UNIT, zoomLevel } from "@/lib/map/zoom-level";

import {
	clearOfPanels,
	clearOfSidePanels,
	clearSideOf,
	drawBox,
	FIT_CLEAR,
	frameTransform,
	holds,
	markersBox,
	revealTransform,
	SIDE_CLEAR,
	type TileBox,
	visibleBox,
} from "./stage-fit";
import {
	easeOut,
	FIT_MAX_TILE_PX,
	FIT_MIN_TILES,
	FLY_MS,
	type Insets,
	MIN_FIT,
	PIN_SIZE_DRIFT,
	PIN_SIZE_REST_MS,
	reducedMotion,
	type Transform,
} from "./stage-model";

/** What the layer was last laid out for: the zoom level and the box it draws in. */
interface Laid {
	level: number;
	view?: TileBox;
}

const NOT_LAID: Laid = { level: Number.NEGATIVE_INFINITY };

export interface CameraLive {
	insets: Insets;
	markers: StageMarker[];
	onViewChange?: (view: ViewState) => void;
}

/**
 * The camera of the map canvas: the one transform of the moving layer, the
 * fits and flights, and the zoom level (lib/map/zoom-level.ts) that the
 * layout of pins and names follows. Moving the camera writes the layer's
 * transform directly, with no React render and no restyle; the layer is laid
 * out for the new zoom when the map rests or has drifted far (PIN_SIZE_REST_MS
 * in ./stage-model.ts).
 */
export function useStageCamera({
	height,
	live,
	width,
}: {
	height: number;
	/** The latest props, for handlers that outlive a render. */
	live: RefObject<CameraLive>;
	width: number;
}) {
	const boxRef = useRef<HTMLDivElement>(null);
	const layerRef = useRef<HTMLDivElement>(null);
	const transform = useRef<Transform>({ s: 1, tx: 0, ty: 0 });
	const size = useRef({ h: 0, w: 0 });
	const fitScale = useRef(1);
	const frame = useRef(0);
	// The scale the layer was last laid out for (0 before the first), and the layout once the map rests.
	const laidOutAt = useRef(0);
	const layoutLater = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined
	);
	// The zoom level the pins, counts and names are laid out for, and the box they are drawn in.
	const [laid, setLaid] = useState<Laid>(NOT_LAID);
	const laidRef = useRef<Laid>(NOT_LAID);

	useLayoutEffect(
		() => () => {
			clearTimeout(layoutLater.current);
			cancelAnimationFrame(frame.current);
		},
		[]
	);

	const worldW = width * UNIT;
	const worldH = height * UNIT;

	/** Lays the layer out for the current zoom (see PIN_SIZE_REST_MS). */
	const layOut = () => {
		clearTimeout(layoutLater.current);
		const layer = layerRef.current;
		const box = boxRef.current;
		if (!(layer && box)) {
			return;
		}
		const { s } = transform.current;
		if (s !== laidOutAt.current) {
			laidOutAt.current = s;
			layer.style.setProperty("--inv", String(1 / s));
		}
		const next = zoomLevel(UNIT * s);
		const lod = lodOf(next);
		if (box.dataset.lod !== lod) {
			box.dataset.lod = lod;
		}
		const visible = visibleNow();
		const before = laidRef.current;
		const same =
			before.level === next &&
			(before.view === undefined
				? visible === undefined
				: visible !== undefined && holds(before.view, visible));
		if (!same) {
			laidRef.current = { level: next, view: visible && drawBox(visible) };
			setLaid(laidRef.current);
		}
	};

	/** The part of the area on screen, once the canvas has a size. */
	const visibleNow = (): TileBox | undefined => {
		const { h, w } = size.current;
		return w > 0 && h > 0
			? visibleBox(transform.current, size.current)
			: undefined;
	};

	/**
	 * Moves the layer; lays it out now when it has drifted far or the screen
	 * has left the drawn box (a long drag), else once the map rests.
	 */
	const apply = () => {
		const layer = layerRef.current;
		if (!layer) {
			return;
		}
		const { s, tx, ty } = transform.current;
		layer.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
		const drift = laidOutAt.current > 0 ? s / laidOutAt.current : 0;
		const drawn = laidRef.current.view;
		const visible = drawn && visibleNow();
		if (
			drift === 0 ||
			drift > PIN_SIZE_DRIFT ||
			drift < 1 / PIN_SIZE_DRIFT ||
			(drawn && visible && !holds(drawn, visible))
		) {
			layOut();
			return;
		}
		clearTimeout(layoutLater.current);
		layoutLater.current = setTimeout(layOut, PIN_SIZE_REST_MS);
	};

	const clampScale = (s: number): number =>
		Math.min(
			Math.max(MAX_TILE_PX / UNIT, fitScale.current),
			Math.max(fitScale.current * MIN_FIT, s)
		);

	/** Keeps a good part of the area on screen. */
	const clamp = (t: Transform): Transform => {
		const { w, h } = size.current;
		const keep = Math.min(w, h) * 0.3;
		return {
			s: t.s,
			tx: Math.min(w - keep, Math.max(keep - worldW * t.s, t.tx)),
			ty: Math.min(h - keep, Math.max(keep - worldH * t.s, t.ty)),
		};
	};

	const currentView = (): ViewState | undefined => {
		const { w, h } = size.current;
		if (w === 0 || h === 0) {
			return;
		}
		const { s, tx, ty } = transform.current;
		return {
			x: (w / 2 - tx) / s / UNIT,
			y: (h / 2 - ty) / s / UNIT,
			z: s / fitScale.current,
		};
	};

	const report = () => {
		const view = currentView();
		if (view) {
			live.current.onViewChange?.(view);
		}
	};

	const stopFlight = () => {
		cancelAnimationFrame(frame.current);
		frame.current = 0;
	};

	const jump = (t: Transform) => {
		stopFlight();
		transform.current = clamp(t);
		apply();
	};

	const fly = (target: Transform) => {
		const to = clamp(target);
		if (reducedMotion()) {
			jump(to);
			report();
			return;
		}
		stopFlight();
		const from = transform.current;
		const start = performance.now();
		const step = (now: number) => {
			const t = Math.min(1, (now - start) / FLY_MS);
			const k = easeOut(t);
			transform.current = {
				s: from.s + (to.s - from.s) * k,
				tx: from.tx + (to.tx - from.tx) * k,
				ty: from.ty + (to.ty - from.ty) * k,
			};
			apply();
			if (t < 1) {
				frame.current = requestAnimationFrame(step);
			} else {
				frame.current = 0;
				layOut();
				report();
			}
		};
		frame.current = requestAnimationFrame(step);
	};

	/** The screen's insets, and the room of the islands floating over the map (SIDE_CLEAR). */
	const livePad = (): Insets => {
		const box = boxRef.current;
		const pad = live.current.insets;
		if (!box?.parentElement) {
			return pad;
		}
		const islands = [
			...box.parentElement.querySelectorAll(`[${SIDE_CLEAR}]`),
		].map((island) => {
			const rect = island.getBoundingClientRect();
			return {
				bottom: rect.bottom,
				height: rect.height,
				left: rect.left,
				right: rect.right,
				side: clearSideOf(island.getAttribute(SIDE_CLEAR)),
				top: rect.top,
				width: rect.width,
			};
		});
		return clearOfSidePanels(pad, box.getBoundingClientRect(), islands);
	};

	const frameBox = (box: TileBox, cap: number): Transform =>
		frameTransform(box, cap, size.current, livePad());

	/** The insets of the whole-area fit: the panels' and the notices' on the bottom edge (FIT_CLEAR). */
	const fitPad = (): Insets => {
		const box = boxRef.current;
		const pad = livePad();
		if (!box?.parentElement) {
			return pad;
		}
		const panels = [
			...box.parentElement.querySelectorAll(`[${FIT_CLEAR}]`),
		].map((panel) => panel.getBoundingClientRect());
		return clearOfPanels(pad, box.getBoundingClientRect(), panels);
	};

	/** Reads the canvas size and the zoom that fits the whole area; false while it has no size. */
	const measure = (): boolean => {
		const box = boxRef.current;
		if (!box) {
			return false;
		}
		const w = box.clientWidth;
		const h = box.clientHeight;
		if (w === 0 || h === 0) {
			return false;
		}
		size.current = { h, w };
		const margin = Math.min(w, h) * 0.05;
		fitScale.current = frameTransform(
			{
				maxX: width + margin / UNIT,
				maxY: height + margin / UNIT,
				minX: -margin / UNIT,
				minY: -margin / UNIT,
			},
			Number.POSITIVE_INFINITY,
			size.current,
			fitPad()
		).s;
		return true;
	};

	const fitAll = (): Transform => {
		const s = fitScale.current;
		const pad = fitPad();
		const { w, h } = size.current;
		return {
			s,
			tx: pad.left + (w - pad.left - pad.right - worldW * s) / 2,
			ty: pad.top + (h - pad.top - pad.bottom - worldH * s) / 2,
		};
	};

	const fitMarkers = (ids: string[]): Transform | undefined => {
		const box = markersBox(live.current.markers, ids);
		if (!box) {
			return;
		}
		const { maxX, maxY, minX, minY } = box;
		const growX = Math.max(4, (FIT_MIN_TILES - (maxX - minX)) / 2);
		const growY = Math.max(4, (FIT_MIN_TILES - (maxY - minY)) / 2);
		return frameBox(
			{
				maxX: maxX + growX,
				maxY: maxY + growY,
				minX: minX - growX,
				minY: minY - growY,
			},
			Math.max(fitScale.current, FIT_MAX_TILE_PX / UNIT)
		);
	};

	/** The middle of the part of the canvas no panel covers. */
	const middle = () => {
		const pad = livePad();
		const { w, h } = size.current;
		return {
			cx: pad.left + (w - pad.left - pad.right) / 2,
			cy: pad.top + (h - pad.top - pad.bottom) / 2,
		};
	};

	/** Opens a count bubble or stack: zooms until its markers stand apart, at least one doubling. */
	const openCluster = (ids: string[]) => {
		const fit = fitMarkers(ids);
		if (!fit) {
			return;
		}
		const { current } = transform;
		const s = clampScale(Math.max(fit.s, current.s * 2));
		const k = s / fit.s;
		const { cx, cy } = middle();
		fly({ s, tx: cx - (cx - fit.tx) * k, ty: cy - (cy - fit.ty) * k });
	};

	const zoomAt = (cx: number, cy: number, factor: number): Transform => {
		const { s, tx, ty } = transform.current;
		const next = clampScale(s * factor);
		const k = next / s;
		return { s: next, tx: cx - (cx - tx) * k, ty: cy - (cy - ty) * k };
	};

	/** Brings one marker into view with `room` kept clear around it. */
	const reveal = (id: string, room?: Partial<Insets>) => {
		const marker = live.current.markers.find((m) => m.id === id);
		if (!marker) {
			return;
		}
		const { current } = transform;
		const next = revealTransform(
			marker,
			current,
			size.current,
			livePad(),
			room
		);
		if (next !== current) {
			fly(next);
		}
	};

	return {
		boxRef,
		clampScale,
		currentView,
		fitAll,
		fitMarkers,
		fitScale,
		fly,
		jump,
		layerRef,
		level: laid.level,
		measure,
		middle,
		openCluster,
		report,
		reveal,
		size,
		stopFlight,
		transform,
		/** Box in tiles the pins, counts and names are drawn in (undefined: everywhere). */
		view: laid.view,
		worldH,
		worldW,
		zoomAt,
	};
}
