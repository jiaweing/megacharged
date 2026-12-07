"use client";

import { createContext } from "react";

/**
 * On phones there is no hover, and a tap selects the record (the map flies
 * to it), so the card that turns live is the one in view: once scrolling
 * has rested, the card closest to the middle of the scroll area that is at
 * least mostly visible is picked. One picker per list; the panel passes its
 * scroll container so "in view" means inside the panel, not the window.
 */

/** Scrolling must rest this long before a card is picked. */
export const SETTLE_MS = 450;
/** Share of a card that must be visible for it to be picked. */
const MIN_VISIBLE = 0.6;

export interface InViewPicker {
	dispose: () => void;
	/** Follows `element`; `onPick` says when it becomes or stops being the pick. */
	watch: (element: Element, onPick: (picked: boolean) => void) => () => void;
}

interface Watched {
	onPick: (picked: boolean) => void;
	visible: boolean;
}

const middleOf = (root: HTMLElement | null): number => {
	if (!root) {
		return window.innerHeight / 2;
	}
	const box = root.getBoundingClientRect();
	return box.top + box.height / 2;
};

export function createInViewPicker(root: HTMLElement | null): InViewPicker {
	const watched = new Map<Element, Watched>();
	let picked: Element | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const pick = () => {
		const middle = middleOf(root);
		let best: Element | undefined;
		let bestDistance = Number.POSITIVE_INFINITY;
		for (const [element, entry] of watched) {
			if (!entry.visible) {
				continue;
			}
			const box = element.getBoundingClientRect();
			const distance = Math.abs(box.top + box.height / 2 - middle);
			if (distance < bestDistance) {
				best = element;
				bestDistance = distance;
			}
		}
		if (best === picked) {
			return;
		}
		if (picked) {
			watched.get(picked)?.onPick(false);
		}
		picked = best;
		if (best) {
			watched.get(best)?.onPick(true);
		}
	};
	const settle = () => {
		clearTimeout(timer);
		timer = setTimeout(pick, SETTLE_MS);
	};
	const leave = () => {
		clearTimeout(timer);
		if (picked) {
			watched.get(picked)?.onPick(false);
			picked = undefined;
		}
	};

	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				const item = watched.get(entry.target);
				if (item) {
					item.visible = entry.intersectionRatio >= MIN_VISIBLE;
				}
			}
			settle();
		},
		{ root, threshold: [0, MIN_VISIBLE, 1] }
	);
	const scroller: HTMLElement | Window = root ?? window;
	// A scroll drops the live model at once; it comes back on the next pick.
	const onScroll = () => {
		leave();
		settle();
	};
	scroller.addEventListener("scroll", onScroll, { passive: true });

	return {
		dispose: () => {
			leave();
			observer.disconnect();
			scroller.removeEventListener("scroll", onScroll);
			watched.clear();
		},
		watch: (element, onPick) => {
			watched.set(element, { onPick, visible: false });
			observer.observe(element);
			return () => {
				if (picked === element) {
					picked = undefined;
				}
				watched.delete(element);
				observer.unobserve(element);
			};
		},
	};
}

/** The picker of the surrounding list; absent outside a list or with a mouse. */
export const InViewContext = createContext<InViewPicker | undefined>(undefined);

/** Phones and tablets: no hover, a coarse pointer. */
export const touchOnly = (): boolean =>
	typeof window !== "undefined" &&
	window.matchMedia("(hover: none) and (pointer: coarse)").matches;
