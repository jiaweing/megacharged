"use client";

import { cn } from "@mocodb/ui/lib/utils";
import {
	type CSSProperties,
	type KeyboardEvent as ReactKeyboardEvent,
	type MouseEvent as ReactMouseEvent,
	type ReactNode,
	type PointerEvent as ReactPointerEvent,
	type Ref,
	useEffect,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
} from "react";

import type {
	Category,
	Ground,
	StageGroup,
	StageMarker,
	ViewState,
} from "@/lib/map/model";

import { CATEGORY_STYLE } from "./category-style";

/** World pixels per tile at scale 1. */
const UNIT = 8;
/** Closest zoom, in screen pixels per tile. */
const MAX_TILE_PX = 72;
/** Furthest zoom, as a share of the zoom that fits the area. */
const MIN_FIT = 0.55;
const DRAG_START_PX = 5;
const FLY_MS = 340;
const WHEEL_SETTLE_MS = 180;
const KEY_PAN_PX = 80;
const KEY_ZOOM = 1.4;
/** Screen pixels per tile below which spawns are dots, and above which pins are full size. */
/** Below this, on a phone showing a whole large area, dots get smaller still. */
const LOD_TINY = 3.6;
const LOD_FAR = 7;
const LOD_NEAR = 13;
/** A fit on a few markers never zooms closer than this many pixels per tile. */
const FIT_MAX_TILE_PX = 22;
const FIT_MIN_TILES = 14;
const REVEAL_TILE_PX = 9;
const WHEEL_STEP = 0.0016;
const PINCH_STEP = 0.012;

interface Transform {
	s: number;
	tx: number;
	ty: number;
}

export interface Insets {
	bottom: number;
	left: number;
	right: number;
	top: number;
}

interface Gesture {
	/** True once the pointer has travelled far enough to count as a drag. */
	moved: boolean;
	/** Distance between two fingers at the last move, 0 before the first. */
	pinch: number;
	startX: number;
	startY: number;
}

const NO_INSETS: Insets = { bottom: 0, left: 0, right: 0, top: 0 };

export interface StageHandle {
	/** Fit the whole area, or just the given markers, on screen. */
	fit: (ids?: string[]) => void;
	/** Bring one marker into view, with room above it for its card. */
	reveal: (id: string, room?: Partial<Insets>) => void;
	view: () => ViewState | undefined;
	zoomBy: (factor: number) => void;
}

const easeOut = (t: number): number => 1 - (1 - t) ** 3;

const reducedMotion = (): boolean =>
	window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The map canvas. Drag to pan, wheel or pinch to zoom, arrow keys and plus and
 * minus from the keyboard. Pins and the card keep their size on screen.
 */
export function MapStage({
	className,
	focus,
	ground,
	groups,
	height,
	hidden,
	initialView,
	insets = NO_INSETS,
	label,
	markers,
	onSelect,
	onViewChange,
	popup,
	popupClassName,
	ref,
	selectedId,
	wheel = "always",
	width,
}: {
	className?: string;
	/** Group id to pick out; every other pin steps back. */
	focus?: string;
	ground: Ground;
	groups: StageGroup[];
	/** Area height in tiles. */
	height: number;
	hidden?: readonly Category[];
	initialView?: ViewState;
	/** Screen space covered by panels, kept clear when fitting. */
	insets?: Insets;
	label: string;
	markers: StageMarker[];
	onSelect?: (id: string | undefined) => void;
	onViewChange?: (view: ViewState) => void;
	/** Card of the picked marker, drawn standing on its pin. */
	popup?: ReactNode;
	/** Classes of the card's holder, to hide it where the card is shown elsewhere. */
	popupClassName?: string;
	ref?: Ref<StageHandle>;
	selectedId?: string;
	/** "ctrl" leaves the plain wheel to the page, for maps inside an article. */
	wheel?: "always" | "ctrl";
	/** Area width in tiles. */
	width: number;
}) {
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
		layer.style.setProperty("--inv", String(1 / s));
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
			const marker = live.current.markers.find((m) => m.id === id);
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
			stopFlight();
		};
	}, [wheel]);

	const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
		if (event.pointerType === "mouse" && event.button !== 0) {
			return;
		}
		if ((event.target as Element).closest(".moco-map-pop")) {
			return;
		}
		stopFlight();
		pointers.current.set(event.pointerId, {
			x: event.clientX,
			y: event.clientY,
		});
		if (pointers.current.size === 1) {
			gesture.current = {
				moved: false,
				pinch: 0,
				startX: event.clientX,
				startY: event.clientY,
			};
		} else {
			gesture.current.pinch = 0;
		}
	};

	const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
		const previous = pointers.current.get(event.pointerId);
		if (!previous) {
			return;
		}
		const box = event.currentTarget;
		const state = gesture.current;
		pointers.current.set(event.pointerId, {
			x: event.clientX,
			y: event.clientY,
		});

		if (pointers.current.size >= 2) {
			const [a, b] = [...pointers.current.values()];
			if (!(a && b)) {
				return;
			}
			const distance = Math.hypot(a.x - b.x, a.y - b.y);
			const rect = box.getBoundingClientRect();
			const midX = (a.x + b.x) / 2 - rect.left;
			const midY = (a.y + b.y) / 2 - rect.top;
			if (state.pinch > 0 && distance > 0) {
				state.moved = true;
				jump(zoomAt(midX, midY, distance / state.pinch));
			}
			state.pinch = distance;
			return;
		}

		if (!state.moved) {
			const travelled = Math.hypot(
				event.clientX - state.startX,
				event.clientY - state.startY
			);
			if (travelled < DRAG_START_PX) {
				return;
			}
			state.moved = true;
			box.setPointerCapture(event.pointerId);
			box.dataset.dragging = "";
		}
		const { s, tx, ty } = transform.current;
		jump({
			s,
			tx: tx + event.clientX - previous.x,
			ty: ty + event.clientY - previous.y,
		});
	};

	const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
		if (!pointers.current.delete(event.pointerId)) {
			return;
		}
		gesture.current.pinch = 0;
		if (pointers.current.size > 0) {
			return;
		}
		delete event.currentTarget.dataset.dragging;
		if (gesture.current.moved) {
			// The click that ends a drag is not a pick.
			swallowClick.current = true;
			setTimeout(() => {
				swallowClick.current = false;
			}, 0);
			report();
		}
	};

	const onClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
		if (swallowClick.current) {
			swallowClick.current = false;
			event.stopPropagation();
			event.preventDefault();
		}
	};

	const onClick = (event: ReactMouseEvent<HTMLDivElement>) => {
		if (!(event.target as Element).closest(".moco-pin, .moco-map-pop")) {
			onSelect?.(undefined);
		}
	};

	const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
		if (event.target !== event.currentTarget) {
			return;
		}
		const { s, tx, ty } = transform.current;
		const { w, h } = size.current;
		const moves: Record<string, Transform> = {
			"-": zoomAt(w / 2, h / 2, 1 / KEY_ZOOM),
			"+": zoomAt(w / 2, h / 2, KEY_ZOOM),
			"=": zoomAt(w / 2, h / 2, KEY_ZOOM),
			"0": fitAll(),
			ArrowDown: { s, tx, ty: ty - KEY_PAN_PX },
			ArrowLeft: { s, tx: tx + KEY_PAN_PX, ty },
			ArrowRight: { s, tx: tx - KEY_PAN_PX, ty },
			ArrowUp: { s, tx, ty: ty + KEY_PAN_PX },
		};
		const move = moves[event.key];
		if (move) {
			event.preventDefault();
			fly(move);
		}
	};

	const icons = new Map<string, string>();
	for (const group of groups) {
		if (group.iconUrl) {
			icons.set(group.id, group.iconUrl);
		}
	}
	const selected = markers.find((marker) => marker.id === selectedId);
	const zones = markers.filter(
		(marker) =>
			marker.bounds &&
			(marker.id === selectedId || (focus !== undefined && marker.g === focus))
	);

	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: the map is a pan and zoom surface with keyboard support
		<div
			aria-label={`Map of ${label}. Drag to move, scroll or pinch to zoom, arrow keys to move, plus and minus to zoom.`}
			className={cn("moco-map", className)}
			data-focus={focus === undefined ? undefined : ""}
			data-lod="mid"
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
			<div
				className="moco-map-world"
				ref={layerRef}
				style={{ height: worldH, width: worldW }}
			>
				{ground.artUrl ? (
					// biome-ignore lint/performance/noImgElement: map art comes from the game API at its own size
					<img
						alt=""
						className="moco-ground-art"
						draggable={false}
						height={worldH}
						src={ground.artUrl}
						width={worldW}
					/>
				) : null}
				{!ground.artUrl && ground.maskUrl ? (
					<div
						aria-hidden="true"
						style={{ "--mask": `url("${ground.maskUrl}")` } as CSSProperties}
					>
						<div className="moco-ground-lip" />
						<div className="moco-ground-fill" />
					</div>
				) : null}

				{zones.map((marker) => {
					const [minX, minY, maxX, maxY] = marker.bounds ?? [0, 0, 0, 0];
					return (
						<span
							aria-hidden="true"
							className="moco-zone"
							key={`zone-${marker.id}`}
							style={
								{
									"--zone": CATEGORY_STYLE[marker.cat].color,
									height: (maxY - minY + 1) * UNIT,
									left: minX * UNIT,
									top: minY * UNIT,
									width: (maxX - minX + 1) * UNIT,
								} as CSSProperties
							}
						/>
					);
				})}

				{markers.map((marker) => {
					const look = CATEGORY_STYLE[marker.cat];
					const Glyph = look.glyph;
					const icon = icons.get(marker.g);
					const active = marker.id === selectedId;
					return (
						<button
							aria-label={marker.label}
							aria-pressed={active}
							className="moco-pin"
							data-cat={marker.cat}
							data-hit={
								focus !== undefined && marker.g === focus ? "" : undefined
							}
							data-label={marker.label}
							key={marker.id}
							onClick={() => onSelect?.(active ? undefined : marker.id)}
							style={
								{
									"--pin-fill": look.color,
									color: look.ink,
									left: marker.x * UNIT,
									top: marker.y * UNIT,
								} as CSSProperties
							}
							tabIndex={active ? 0 : -1}
							type="button"
						>
							{icon ? (
								// biome-ignore lint/performance/noImgElement: game icons come from the game API at their final size
								<img
									alt=""
									decoding="async"
									height={96}
									loading="lazy"
									src={icon}
									width={96}
								/>
							) : (
								<Glyph />
							)}
						</button>
					);
				})}

				{selected && popup ? (
					<div
						className={cn("moco-map-pop", popupClassName)}
						style={{ left: selected.x * UNIT, top: selected.y * UNIT }}
					>
						{popup}
					</div>
				) : null}
			</div>
		</div>
	);
}
