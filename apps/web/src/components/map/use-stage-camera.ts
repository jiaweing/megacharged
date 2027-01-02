"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";

import type { StageMarker, ViewState } from "@/lib/map/model";
import { MAX_TILE_PX, UNIT } from "@/lib/map/zoom-level";

import {
	clearOfPanels,
	clearOfSidePanels,
	clearSideOf,
	FIT_CLEAR,
	type Flight,
	flightAt,
	frameTransform,
	markersBox,
	revealTransform,
	SIDE_CLEAR,
	type TileBox,
} from "./stage-fit";
import {
	FIT_MAX_TILE_PX,
	FIT_MIN_TILES,
	type Insets,
	MIN_FIT,
	reducedMotion,
	type Transform,
} from "./stage-model";
import { useStageLayout } from "./use-stage-layout";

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
 * out for the new zoom when the map rests or has drifted far
 * (./use-stage-layout.ts).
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
	const { follow, layOut, layOutAtRest, level, view } = useStageLayout({
		boxRef,
		layerRef,
		size,
		transform,
	});

	useLayoutEffect(() => () => cancelAnimationFrame(frame.current), []);

	const worldW = width * UNIT;
	const worldH = height * UNIT;

	/** Moves the layer to where the camera is. */
	const apply = (flight?: Flight) => {
		const layer = layerRef.current;
		if (!layer) {
			return;
		}
		const { s, tx, ty } = transform.current;
		layer.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
		follow(flight);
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
		if (frame.current !== 0) {
			cancelAnimationFrame(frame.current);
			frame.current = 0;
			layOutAtRest();
		}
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
		cancelAnimationFrame(frame.current);
		const flight = { from: transform.current, start: performance.now(), to };
		const step = (now: number) => {
			transform.current = flightAt(flight, now);
			apply(flight);
			if (transform.current === to) {
				frame.current = 0;
				layOut();
				report();
			} else {
				frame.current = requestAnimationFrame(step);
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
		level,
		measure,
		middle,
		openCluster,
		report,
		reveal,
		size,
		stopFlight,
		transform,
		/** Box in tiles the pins, counts and names are drawn in (undefined: everywhere). */
		view,
		worldH,
		worldW,
		zoomAt,
	};
}
