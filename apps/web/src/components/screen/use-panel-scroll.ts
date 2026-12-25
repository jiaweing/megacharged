"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";

import { startsAtTop } from "@/lib/screen/panel-scroll";

/**
 * Gives every panel in a shared scrolling box a place of its own: a list
 * opens at its top, and Back finds the menu where it was left. On a phone
 * the box goes away while a record is open, and its place comes back with it.
 */
export function usePanelScroll(
	name: string,
	scroller: RefObject<HTMLElement | null>
) {
	const places = useRef(new Map<string, number>());
	const shown = useRef<{ box: HTMLElement; name: string } | undefined>(
		undefined
	);

	// After every draw: the box can come and go without a change of name.
	useLayoutEffect(() => {
		const box = scroller.current;
		const last = shown.current;
		if (!box || (last?.box === box && last.name === name)) {
			return;
		}
		shown.current = { box, name };
		if (last?.box !== box) {
			box.addEventListener(
				"scroll",
				() => {
					if (shown.current?.box === box) {
						places.current.set(shown.current.name, box.scrollTop);
					}
				},
				{ passive: true }
			);
		}
		if (last) {
			box.scrollTop = startsAtTop(last.name, name)
				? 0
				: (places.current.get(name) ?? 0);
		}
	});
}
