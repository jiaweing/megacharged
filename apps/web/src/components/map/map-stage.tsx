"use client";

import { cn } from "@mocodb/ui/lib/utils";
import {
	useEffect,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

import { clusterStep } from "@/lib/map/cluster";
import type { StageMarker, ViewState } from "@/lib/map/model";

import { stageInput } from "./stage-input";
import {
	easeOut,
	FIT_MAX_TILE_PX,
	FIT_MIN_TILES,
	FLY_MS,
	type Gesture,
	LOD_FAR,
	LOD_NEAR,
	LOD_TINY,
	MAX_TILE_PX,
	type MapStageProps,
	MIN_FIT,
	NO_INSETS,
	PIN_SIZE_BUSY_FROM,
	PIN_SIZE_EVERY_MS,
	PINCH_STEP,
	REVEAL_TILE_PX,
	reducedMotion,
	type Transform,
	UNIT,
	WHEEL_SETTLE_MS,
	WHEEL_STEP,
} from "./stage-model";
import { StageWorld } from "./stage-world";

export type { Insets, StageHandle } from "./stage-model";

/**
 * The map canvas. Drag to pan, wheel or pinch to zoom, arrow keys and plus and
 * minus from the keyboard. Pins and the card keep their size on screen.
 */
export function MapStage({
	children,
	className,
	focus,
	found,
	ground,
	groups,
	height,
	hidden,
	initialView,
	insets = NO_INSETS,
	label,
	loose,
	markers,
	names = false,
	onSelect,
	onViewChange,
	popup,
	popupClassName,
	ref,
	selectedId,
	wheel = "always",
	width,
}: MapStageProps) {
	const boxRef = useRef<HTMLDivElement>(null);
	const layerRef = useRef<HTMLDivElement>(null);
	const transform = useRef<Transform>({ s: 1, tx: 0, ty: 0 });
	const size = useRef({ h: 0, w: 0 });
	const fitScale = useRef(1);
	const frame = useRef(0);
	const pointers = useRef(new Map<number, { x: number; y: number }>());
	const gesture = useRef<Gesture>({
		moved: false,
		pinch: 0,
		startX: 0,
		startY: 0,
	});
	const swallowClick = useRef<boolean>(false);
	const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	// When the pins last took their size from the zoom, and the catch-up for a busy map.
	const pinSizeAt = useRef(0);
	const pinSizeLater = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined
	);
	// The zoom step the count bubbles were worked out for; changes a few times per doubling.
	const [zoomStep, setZoomStep] = useState(Number.POSITIVE_INFINITY);

	// The latest props, for handlers that outlive a render.
	const live = useRef({ insets, markers, onViewChange });
	useLayoutEffect(() => {
		live.current = { insets, markers, onViewChange };
	});

	const worldW = width * UNIT;
	const worldH = height * UNIT;

	const apply = () => {
		const layer = layerRef.current;
		const box = boxRef.current;
		if (!(layer && box)) {
			return;
		}
		const { s, tx, ty } = transform.current;
		layer.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
		const sizePins = () => {
			pinSizeAt.current = performance.now();
			layer.style.setProperty("--inv", String(1 / transform.current.s));
		};
		clearTimeout(pinSizeLater.current);
		const busy = live.current.markers.length >= PIN_SIZE_BUSY_FROM;
		if (busy && performance.now() - pinSizeAt.current < PIN_SIZE_EVERY_MS) {
			pinSizeLater.current = setTimeout(sizePins, PIN_SIZE_EVERY_MS);
		} else {
			sizePins();
		}
		const tilePx = UNIT * s;
		let lod = "mid";
		if (tilePx < LOD_TINY) {
			lod = "far tiny";
		} else if (tilePx < LOD_FAR) {
			lod = "far";
		} else if (tilePx >= LOD_NEAR) {
			lod = "near";
		}
		if (box.dataset.lod !== lod) {
			box.dataset.lod = lod;
		}
		setZoomStep(clusterStep(tilePx));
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
				report();
			}
		};
		frame.current = requestAnimationFrame(step);
	};

	/** The transform that puts a tile box in the middle of the free screen space. */
	const frameBox = (
		minX: number,
		minY: number,
		maxX: number,
		maxY: number,
		cap: number
	): Transform => {
		const { w, h } = size.current;
		const pad = live.current.insets;
		const freeW = Math.max(120, w - pad.left - pad.right);
		const freeH = Math.max(120, h - pad.top - pad.bottom);
		const s = Math.min(
			cap,
			freeW / ((maxX - minX) * UNIT),
			freeH / ((maxY - minY) * UNIT)
		);
		const cx = ((minX + maxX) / 2) * UNIT;
		const cy = ((minY + maxY) / 2) * UNIT;
		return {
			s,
			tx: pad.left + freeW / 2 - cx * s,
			ty: pad.top + freeH / 2 - cy * s,
		};
	};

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
		fitScale.current = frameBox(
			-margin / UNIT,
			-margin / UNIT,
			width + margin / UNIT,
			height + margin / UNIT,
			Number.POSITIVE_INFINITY
		).s;
		return true;
	};

	const fitAll = (): Transform => {
		const s = fitScale.current;
		const pad = live.current.insets;
		const { w, h } = size.current;
		return {
			s,
			tx: pad.left + (w - pad.left - pad.right - worldW * s) / 2,
			ty: pad.top + (h - pad.top - pad.bottom - worldH * s) / 2,
		};
	};

	const fitMarkers = (ids: string[]): Transform | undefined => {
		const wanted = new Set(ids);
		let minX = Number.POSITIVE_INFINITY;
		let minY = Number.POSITIVE_INFINITY;
		let maxX = Number.NEGATIVE_INFINITY;
		let maxY = Number.NEGATIVE_INFINITY;
		for (const marker of live.current.markers) {
			if (wanted.has(marker.id)) {
				minX = Math.min(minX, marker.x);
				minY = Math.min(minY, marker.y);
				maxX = Math.max(maxX, marker.x);
				maxY = Math.max(maxY, marker.y);
			}
		}
		if (!Number.isFinite(minX)) {
			return;
		}
		const growX = Math.max(4, (FIT_MIN_TILES - (maxX - minX)) / 2);
		const growY = Math.max(4, (FIT_MIN_TILES - (maxY - minY)) / 2);
		return frameBox(
			minX - growX,
			minY - growY,
			maxX + growX,
			maxY + growY,
			Math.max(fitScale.current, FIT_MAX_TILE_PX / UNIT)
		);
	};

	/** Opens a count bubble: zooms until its markers stand apart, at least one doubling. */
	const openCluster = (ids: string[]) => {
		const fit = fitMarkers(ids);
		if (!fit) {
			return;
		}
		const { current } = transform;
		const s = clampScale(Math.max(fit.s, current.s * 2));
		const k = s / fit.s;
		const { w, h } = size.current;
		const pad = live.current.insets;
		const cx = pad.left + (w - pad.left - pad.right) / 2;
		const cy = pad.top + (h - pad.top - pad.bottom) / 2;
		fly({ s, tx: cx - (cx - fit.tx) * k, ty: cy - (cy - fit.ty) * k });
	};

	const zoomAt = (cx: number, cy: number, factor: number): Transform => {
		const { s, tx, ty } = transform.current;
		const next = clampScale(s * factor);
		const k = next / s;
		return { s: next, tx: cx - (cx - tx) * k, ty: cy - (cy - ty) * k };
	};

	useImperativeHandle(ref, () => ({
		fit: (ids) => {
			fly((ids && fitMarkers(ids)) || fitAll());
		},
		reveal: (id, room) => {
			const marker: StageMarker | undefined = live.current.markers.find(
				(m) => m.id === id
			);
			if (!marker) {
				return;
			}
			const { w, h } = size.current;
			const pad = live.current.insets;
			const top = pad.top + (room?.top ?? 24);
			const bottom = h - pad.bottom - (room?.bottom ?? 24);
			const left = pad.left + (room?.left ?? 24);
			const right = w - pad.right - (room?.right ?? 24);
			const { current } = transform;
			const s = Math.max(current.s, REVEAL_TILE_PX / UNIT);
			const k = s / current.s;
			// Zoom towards the marker first, then nudge it into the free space.
			const sx = marker.x * UNIT * current.s + current.tx;
			const sy = marker.y * UNIT * current.s + current.ty;
			let tx = sx - (sx - current.tx) * k;
			let ty = sy - (sy - current.ty) * k;
			const px = marker.x * UNIT * s + tx;
			const py = marker.y * UNIT * s + ty;
			if (left < right) {
				tx += Math.min(right, Math.max(left, px)) - px;
			}
			if (top < bottom) {
				ty += Math.min(bottom, Math.max(top, py)) - py;
			}
			if (s !== current.s || tx !== current.tx || ty !== current.ty) {
				fly({ s, tx, ty });
			}
		},
		view: currentView,
		zoomBy: (factor) => {
			const pad = live.current.insets;
			const { w, h } = size.current;
			fly(
				zoomAt(
					pad.left + (w - pad.left - pad.right) / 2,
					pad.top + (h - pad.top - pad.bottom) / 2,
					factor
				)
			);
		},
	}));

	// First paint: the shared view when the link has one, else the whole area.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once per mounted area
	useLayoutEffect(() => {
		if (!measure()) {
			return;
		}
		if (initialView) {
			const s = clampScale(fitScale.current * initialView.z);
			const { w, h } = size.current;
			jump({
				s,
				tx: w / 2 - initialView.x * UNIT * s,
				ty: h / 2 - initialView.y * UNIT * s,
			});
		} else {
			jump(fitAll());
		}
	}, []);

	// Keep the same spot in the middle when the window changes size.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the observer reads the latest values through refs
	useEffect(() => {
		const box = boxRef.current;
		if (!box) {
			return;
		}
		const observer = new ResizeObserver(() => {
			const before = currentView();
			const { w: oldW, h: oldH } = size.current;
			const wasFit = Math.abs(transform.current.s - fitScale.current) < 0.0005;
			if (!measure()) {
				return;
			}
			const { w, h } = size.current;
			if (w === oldW && h === oldH) {
				return;
			}
			if (!before || wasFit) {
				jump(fitAll());
				return;
			}
			const s = clampScale(transform.current.s);
			jump({
				s,
				tx: w / 2 - before.x * UNIT * s,
				ty: h / 2 - before.y * UNIT * s,
			});
		});
		observer.observe(box);
		return () => observer.disconnect();
	}, []);

	// The wheel needs a listener that may cancel the page scroll.
	// biome-ignore lint/correctness/useExhaustiveDependencies: handlers read the latest values through refs
	useEffect(() => {
		const box = boxRef.current;
		if (!box) {
			return;
		}
		const onWheel = (event: WheelEvent) => {
			if (wheel === "ctrl" && !(event.ctrlKey || event.metaKey)) {
				return;
			}
			if ((event.target as Element | null)?.closest(".moco-map-pop")) {
				return;
			}
			event.preventDefault();
			const rect = box.getBoundingClientRect();
			const step = event.ctrlKey ? PINCH_STEP : WHEEL_STEP;
			const delta = event.deltaMode === 1 ? event.deltaY * 32 : event.deltaY;
			jump(
				zoomAt(
					event.clientX - rect.left,
					event.clientY - rect.top,
					Math.exp(-delta * step)
				)
			);
			clearTimeout(settle.current);
			settle.current = setTimeout(report, WHEEL_SETTLE_MS);
		};
		box.addEventListener("wheel", onWheel, { passive: false });
		return () => {
			box.removeEventListener("wheel", onWheel);
			clearTimeout(settle.current);
			clearTimeout(pinSizeLater.current);
			stopFlight();
		};
	}, [wheel]);

	const {
		onClick,
		onClickCapture,
		onKeyDown,
		onPointerDown,
		onPointerEnd,
		onPointerMove,
	} = stageInput({
		fitAll,
		fly,
		gesture,
		jump,
		onSelect,
		pointers,
		report,
		size,
		stopFlight,
		swallowClick,
		transform,
		zoomAt,
	});

	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: the map is a pan and zoom surface with keyboard support
		<div
			aria-label={`Map of ${label}. Drag to move, scroll, pinch or double tap to zoom, arrow keys to move, plus and minus to zoom.`}
			className={cn("moco-map", className)}
			data-focus={focus === undefined ? undefined : ""}
			data-lod="mid"
			data-names={names ? "" : undefined}
			data-off={hidden && hidden.length > 0 ? hidden.join(" ") : undefined}
			onClick={onClick}
			onClickCapture={onClickCapture}
			onKeyDown={onKeyDown}
			onPointerCancel={onPointerEnd}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={onPointerEnd}
			ref={boxRef}
			role="application"
			// biome-ignore lint/a11y/noNoninteractiveTabindex: the map takes keyboard panning
			tabIndex={0}
		>
			<StageWorld
				focus={focus}
				found={found}
				ground={ground}
				groups={groups}
				hidden={hidden}
				loose={loose}
				markers={markers}
				onCluster={openCluster}
				onSelect={onSelect}
				popup={popup}
				popupClassName={popupClassName}
				ref={layerRef}
				selectedId={selectedId}
				worldH={worldH}
				worldW={worldW}
				zoomStep={zoomStep}
			>
				{children}
			</StageWorld>
		</div>
	);
}
