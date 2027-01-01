"use client";

import { swipeStep } from "@mocodb/ui/lib/drawer-pull";
import { underTouch } from "@mocodb/ui/lib/touch-owner";
import { useEffect, useRef } from "react";

/** The phone's own "go back" starts this close to the sides of the screen. */
const EDGE_PX = 24;

/**
 * A flick sideways on `box` steps to the next thing (1, to the left) or the
 * one before (-1). What moves sideways itself, such as a row of pills or a
 * 3D model, keeps its drag. Always beside buttons that do the same.
 */
export function useSwipe(
	box: HTMLElement | null,
	onStep: ((step: -1 | 1) => void) | undefined
) {
	const latest = useRef(onStep);
	useEffect(() => {
		latest.current = onStep;
	});
	const active = Boolean(onStep);

	useEffect(() => {
		if (!(box && active)) {
			return;
		}
		const ends = new AbortController();
		const options = { passive: true, signal: ends.signal };
		let from: { time: number; x: number; y: number } | undefined;
		box.addEventListener(
			"touchstart",
			(event) => {
				const [touch] = event.touches;
				from = undefined;
				if (
					event.touches.length === 1 &&
					touch &&
					touch.clientX > EDGE_PX &&
					touch.clientX < window.innerWidth - EDGE_PX &&
					event.target instanceof Element &&
					!underTouch(event.target, box).sideways
				) {
					from = { time: event.timeStamp, x: touch.clientX, y: touch.clientY };
				}
			},
			options
		);
		box.addEventListener(
			"touchend",
			(event) => {
				const [touch] = event.changedTouches;
				const start = from;
				from = undefined;
				if (!(start && touch)) {
					return;
				}
				const step = swipeStep(
					touch.clientX - start.x,
					touch.clientY - start.y,
					event.timeStamp - start.time
				);
				if (step !== 0) {
					latest.current?.(step);
				}
			},
			options
		);
		box.addEventListener(
			"touchcancel",
			() => {
				from = undefined;
			},
			options
		);
		return () => ends.abort();
	}, [active, box]);
}
