"use client";

import { type RefObject, useLayoutEffect, useRef, useState } from "react";

import { lodOf, UNIT, zoomLevel } from "@/lib/map/zoom-level";

import {
	drawBox,
	drifted,
	type Flight,
	holds,
	landsFirst,
	type TileBox,
	visibleBox,
} from "./stage-fit";
import { PIN_SIZE_REST_MS, type Transform } from "./stage-model";

/** What the layer was last laid out for: the zoom level and the box it draws in. */
interface Laid {
	/** When it was asked for. */
	asked: number;
	level: number;
	/** The scale it lands at, when it was laid out ahead of a flight's landing. */
	s?: number;
	view?: TileBox;
}

const NOT_LAID: Laid = { asked: 0, level: Number.NEGATIVE_INFINITY };

/** Writes what the styles take from the scale: the pin size and the detail. */
function sizeLayer(box: HTMLElement, layer: HTMLElement, s: number) {
	layer.style.setProperty("--inv", String(1 / s));
	const lod = lodOf(zoomLevel(UNIT * s));
	if (box.dataset.lod !== lod) {
		box.dataset.lod = lod;
	}
}

/**
 * When the moving layer of the map is laid out again for a new zoom or a new
 * place (PIN_SIZE_REST_MS in ./stage-model.ts): the pin size, the zoom level
 * of the pins, counts and names, and the box they are drawn in. The camera
 * (./use-stage-camera.ts) calls `follow` after every move.
 */
export function useStageLayout({
	boxRef,
	layerRef,
	size,
	transform,
}: {
	boxRef: RefObject<HTMLDivElement | null>;
	layerRef: RefObject<HTMLDivElement | null>;
	size: RefObject<{ h: number; w: number }>;
	transform: RefObject<Transform>;
}) {
	const [laid, setLaid] = useState<Laid>(NOT_LAID);
	// The layout last asked for, and the one on the map: the same once React has drawn it.
	const askedFor = useRef<Laid>(NOT_LAID);
	const shown = useRef<Laid>(NOT_LAID);
	// How long the last layout took, from asking for it to seeing it (0 until one is timed).
	const cost = useRef(0);
	// The scale the pins are sized for (0 before the first layout).
	const sizedFor = useRef(0);
	// The flight whose landing is laid out already.
	const landing = useRef<Flight | undefined>(undefined);
	const later = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

	useLayoutEffect(() => () => clearTimeout(later.current), []);

	useLayoutEffect(() => {
		if (laid === NOT_LAID) {
			return;
		}
		const first = shown.current === NOT_LAID;
		shown.current = laid;
		const box = boxRef.current;
		const layer = layerRef.current;
		if (box && layer && laid.s !== undefined && laid.s !== sizedFor.current) {
			sizedFor.current = laid.s;
			sizeLayer(box, layer, laid.s);
		}
		// The first is drawn while the page still starts: it says little of the next.
		if (first) {
			return;
		}
		// A task started in the next frame runs once that frame is painted.
		let painted: ReturnType<typeof setTimeout> | undefined;
		const frame = requestAnimationFrame(() => {
			painted = setTimeout(() => {
				cost.current = performance.now() - laid.asked;
			});
		});
		return () => {
			cancelAnimationFrame(frame);
			clearTimeout(painted);
		};
	}, [boxRef, laid, layerRef]);

	/** The part of the area on screen from there, once the canvas has a size. */
	const visibleFrom = (at: Transform): TileBox | undefined => {
		const { h, w } = size.current;
		return w > 0 && h > 0 ? visibleBox(at, size.current) : undefined;
	};

	/** Lays the layer out for where the camera is, or for where it will land. */
	const layOut = (landingAt?: Transform) => {
		clearTimeout(later.current);
		const box = boxRef.current;
		const layer = layerRef.current;
		if (!(box && layer)) {
			return;
		}
		const at = landingAt ?? transform.current;
		const level = zoomLevel(UNIT * at.s);
		const visible = visibleFrom(at);
		const before = askedFor.current;
		const same =
			before.level === level &&
			(before.view === undefined
				? visible === undefined
				: visible !== undefined && holds(before.view, visible));
		if (!same) {
			askedFor.current = {
				asked: performance.now(),
				level,
				s: landingAt?.s,
				view: visible && drawBox(visible),
			};
			setLaid(askedFor.current);
		}
		// Until the pins of the landing are drawn, the ones there keep the size
		// of the zoom now; the effect above sizes the new ones as they appear.
		const { s } = askedFor.current === shown.current ? at : transform.current;
		if (s !== sizedFor.current) {
			sizedFor.current = s;
			sizeLayer(box, layer, s);
		}
	};

	/** Lays the layer out once the map has rested. */
	const layOutAtRest = () => {
		clearTimeout(later.current);
		later.current = setTimeout(layOut, PIN_SIZE_REST_MS);
	};

	/**
	 * After a move: lays the layer out now when it has drifted far or the
	 * screen has left the drawn box (a long drag), else once the map rests. In
	 * a flight, a layout that would only show as the map lands is made for the
	 * landing, and is the last one of that flight.
	 */
	const follow = (flight?: Flight) => {
		if (flight && landing.current === flight) {
			return;
		}
		const drawn = askedFor.current.view;
		const visible = visibleFrom(transform.current);
		const due =
			drifted(transform.current.s, sizedFor.current) ||
			(drawn && visible && !holds(drawn, visible));
		if (!due) {
			// A flight is laid out as it lands.
			if (!flight) {
				layOutAtRest();
			}
			return;
		}
		if (
			flight &&
			landsFirst(flight, performance.now() + cost.current, size.current)
		) {
			landing.current = flight;
			layOut(flight.to);
			return;
		}
		layOut();
	};

	return { follow, layOut, layOutAtRest, level: laid.level, view: laid.view };
}
