"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";

import { startsAtTop } from "@/lib/screen/panel-scroll";

/**
 * This long without a change and the panel has its new width. The slide takes
 * 200 ms, but a busy computer can leave a second between two of its steps.
 */
const SETTLED_MS = 2000;
/** The reader took over: the panel stops holding its place. */
const READER_EVENTS = ["wheel", "touchstart", "pointerdown", "keydown"];

/** Kept outside the screen: another map draws the whole screen anew. */
const places = new Map<string, number>();
let lastName: string | undefined;

/** How far down a panel was left; 0 for one that was not open yet. */
export const placeOfPanel = (name: string): number => places.get(name) ?? 0;

/**
 * Keeps the box at one place while its width still changes. Lines wrap
 * differently at every width, so the browser would drift from the place it
 * was given. Returns how to let go early.
 */
function holdPlace(box: HTMLElement, place: number): () => void {
	const reader = new AbortController();
	let settled: ReturnType<typeof setTimeout> | undefined;
	const watcher = new ResizeObserver(() => {
		box.scrollTop = place;
		clearTimeout(settled);
		settled = setTimeout(letGo, SETTLED_MS);
	});
	function letGo() {
		clearTimeout(settled);
		watcher.disconnect();
		reader.abort();
	}
	for (const event of READER_EVENTS) {
		box.addEventListener(event, letGo, {
			passive: true,
			signal: reader.signal,
		});
	}
	box.scrollTop = place;
	watcher.observe(box);
	return letGo;
}

/**
 * Gives every panel in a shared scrolling box a place of its own: a list
 * opens at its top, and Back finds the menu where it was left. On a phone
 * the box goes away while a record is open, and its place comes back with it.
 */
export function usePanelScroll(
	name: string,
	scroller: RefObject<HTMLElement | null>
) {
	const letGo = useRef<(() => void) | undefined>(undefined);
	const shown = useRef<{ box: HTMLElement; name: string } | undefined>(
		undefined
	);

	// After every draw: the box can come and go without a change of name.
	useLayoutEffect(() => {
		const box = scroller.current;
		const before = shown.current;
		if (!box || (before?.box === box && before.name === name)) {
			return;
		}
		shown.current = { box, name };
		if (before?.box !== box) {
			box.addEventListener(
				"scroll",
				() => {
					if (box.isConnected && shown.current?.box === box) {
						places.set(shown.current.name, box.scrollTop);
					}
				},
				{ passive: true }
			);
		}
		if (lastName !== undefined) {
			letGo.current?.();
			const place = startsAtTop(lastName, name) ? 0 : placeOfPanel(name);
			letGo.current = holdPlace(box, place);
		}
		lastName = name;
	});
}
