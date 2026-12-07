"use client";

import { cn } from "@mocodb/ui/lib/utils";
import {
	type UIEvent,
	useEffect,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
} from "react";

import type { StageZone } from "@/lib/map/model";
import { UNIT } from "@/lib/map/zoom-level";

import { stageInput } from "./stage-input";
import {
	type Gesture,
	type MapStageProps,
	NO_INSETS,
	PINCH_STEP,
	WHEEL_SETTLE_MS,
	WHEEL_STEP,
} from "./stage-model";
import { StageWorld } from "./stage-world";
import { type CameraLive, useStageCamera } from "./use-stage-camera";

export type { Insets, StageHandle } from "./stage-model";

const NO_ZONES: StageZone[] = [];

/**
 * The map moves by its transform only. Focusing a pin or badge off screen
 * (Tab) makes the browser scroll the clipped canvas to it, which would shift
 * the whole map; this puts it back.
 */
const keepUnscrolled = (event: UIEvent<HTMLDivElement>) => {
	const box = event.currentTarget;
	if (box.scrollLeft !== 0 || box.scrollTop !== 0) {
		box.scrollLeft = 0;
		box.scrollTop = 0;
	}
};

/** What takes the wheel and the pointer itself, so the map leaves it alone. */
const OWN_INPUT = ".moco-map-pop, .moco-pile-list";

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
	grouped = true,
	groups,
	height,
	hidden,
	initialView,
	insets = NO_INSETS,
	kindOf,
	label,
	markers,
	names = false,
	onOpenPlace,
	onSelect,
	onViewChange,
	places,
	popup,
	popupClassName,
	ref,
	selectedId,
	wheel = "always",
	width,
	zones = NO_ZONES,
}: MapStageProps) {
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
	const live = useRef<CameraLive>({ insets, markers, onViewChange });
	useLayoutEffect(() => {
		live.current = { insets, markers, onViewChange };
	});

	const camera = useStageCamera({ height, live, width });
	const {
		boxRef,
		clampScale,
		currentView,
		fitAll,
		fitMarkers,
		fitScale,
		fly,
		jump,
		measure,
		middle,
		report,
		reveal,
		size,
		transform,
		zoomAt,
	} = camera;

	useImperativeHandle(ref, () => ({
		fit: (ids) => {
			fly((ids && fitMarkers(ids)) || fitAll());
		},
		flyTo: (ids, room) => {
			const [only] = ids;
			if (ids.length === 1 && only !== undefined) {
				reveal(only, room);
			} else if (ids.length > 1) {
				fly(fitMarkers(ids) ?? fitAll());
			}
		},
		reveal,
		view: currentView,
		zoomBy: (factor) => {
			const { cx, cy } = middle();
			fly(zoomAt(cx, cy, factor));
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
			if ((event.target as Element | null)?.closest(OWN_INPUT)) {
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
			camera.stopFlight();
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
		stopFlight: camera.stopFlight,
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
			data-grouped={grouped ? "" : undefined}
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
			onScroll={keepUnscrolled}
			ref={boxRef}
			role="application"
			// biome-ignore lint/a11y/noNoninteractiveTabindex: the map takes keyboard panning
			tabIndex={0}
		>
			<StageWorld
				focus={focus}
				found={found}
				ground={ground}
				grouped={grouped}
				groups={groups}
				hidden={hidden}
				kindOf={kindOf}
				level={camera.level}
				markers={markers}
				names={names}
				onCluster={camera.openCluster}
				onOpenPlace={onOpenPlace}
				onReveal={camera.reveal}
				onSelect={onSelect}
				places={places}
				popup={popup}
				popupClassName={popupClassName}
				ref={camera.layerRef}
				selectedId={selectedId}
				view={camera.view}
				worldH={camera.worldH}
				worldW={camera.worldW}
				zones={zones}
			>
				{children}
			</StageWorld>
		</div>
	);
}
