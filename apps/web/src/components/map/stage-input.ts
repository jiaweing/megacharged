import type {
	KeyboardEvent as ReactKeyboardEvent,
	MouseEvent as ReactMouseEvent,
	PointerEvent as ReactPointerEvent,
	RefObject,
} from "react";

import {
	DOUBLE_TAP_MS,
	DOUBLE_TAP_PX,
	DOUBLE_TAP_ZOOM,
	DRAG_START_PX,
	type Gesture,
	KEY_PAN_PX,
	KEY_ZOOM,
	type Transform,
} from "./stage-model";

/** What a tap can land on: a click there picks it, so it is not a tap on the map. */
const THINGS =
	".moco-pin, .moco-cluster, .moco-map-pop, .moco-pile-list, .moco-story-plate, .moco-zone-shape, .moco-zone-label";
/** What takes the pointer itself: a drag that starts there does not move the map. */
const OWN_POINTER = ".moco-map-pop, .moco-pile-list";

/**
 * Did this happen on the map itself? A phone's drawer opened from the map
 * (the pile list) sits in a portal outside it, yet React still bubbles its
 * taps up here; those are not the map's.
 */
const ownTarget = (event: { currentTarget: Element; target: EventTarget }) =>
	event.currentTarget.contains(event.target as Node);

/** What the pointer and keyboard handlers of the map need from its stage. */
export interface StageInputDeps {
	fitAll: () => Transform;
	fly: (target: Transform) => void;
	gesture: RefObject<Gesture>;
	jump: (t: Transform) => void;
	onSelect?: (id: string | undefined) => void;
	pointers: RefObject<Map<number, { x: number; y: number }>>;
	report: () => void;
	size: RefObject<{ h: number; w: number }>;
	stopFlight: () => void;
	swallowClick: RefObject<boolean>;
	transform: RefObject<Transform>;
	zoomAt: (cx: number, cy: number, factor: number) => Transform;
}

/** Drag, pinch, click and keyboard handlers of the map canvas. */
export function stageInput({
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
}: StageInputDeps) {
	const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
		if (event.pointerType === "mouse" && event.button !== 0) {
			return;
		}
		if ((event.target as Element).closest(OWN_POINTER) || !ownTarget(event)) {
			return;
		}
		stopFlight();
		pointers.current.set(event.pointerId, {
			x: event.clientX,
			y: event.clientY,
		});
		if (pointers.current.size === 1) {
			gesture.current = {
				...gesture.current,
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
		const state = gesture.current;
		if (!state.moved && event.type === "pointerup") {
			// A second tap close to the first zooms in there, on any device.
			const onThing = (event.target as Element).closest(THINGS);
			const now = event.timeStamp;
			if (
				!onThing &&
				state.tapAt !== undefined &&
				now - state.tapAt < DOUBLE_TAP_MS &&
				Math.hypot(
					event.clientX - (state.tapX ?? 0),
					event.clientY - (state.tapY ?? 0)
				) < DOUBLE_TAP_PX
			) {
				state.tapAt = undefined;
				const rect = event.currentTarget.getBoundingClientRect();
				fly(
					zoomAt(
						event.clientX - rect.left,
						event.clientY - rect.top,
						DOUBLE_TAP_ZOOM
					)
				);
			} else {
				state.tapAt = onThing ? undefined : now;
				state.tapX = event.clientX;
				state.tapY = event.clientY;
			}
		}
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
		if (ownTarget(event) && !(event.target as Element).closest(THINGS)) {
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

	return {
		onClick,
		onClickCapture,
		onKeyDown,
		onPointerDown,
		onPointerEnd,
		onPointerMove,
	};
}
