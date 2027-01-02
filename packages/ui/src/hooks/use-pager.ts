"use client";

import { speedOf, TAP_PX } from "@mocodb/ui/lib/drawer-pull";
import { givenWay, pageStep, stepOf } from "@mocodb/ui/lib/pager";
import { picksText, underTouch } from "@mocodb/ui/lib/touch-owner";
import {
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { flushSync } from "react-dom";

/**
 * Tabs whose pages lie side by side on a phone: the page and the mark on the
 * active tab follow the finger, and a tap slides the same way. Only the open
 * page is there, and while it moves the one beside it. Every page scrolls by
 * itself, so each keeps its own place.
 *
 * The mark reads its place, in tabs from the left, from `--tab-at` while the
 * finger holds it; without that it is at the open tab, and its own transition
 * takes it there.
 */

/** The phone's own "go back" starts this close to the sides of the screen. */
const EDGE_PX = 24;
/** The mark on a phone slides as long and in the same way (PAGER_MARK). */
const SLIDE: KeyframeAnimationOptions = {
	duration: 320,
	easing: "cubic-bezier(0.32,0.72,0,1)",
};
/** For the mark: the slide of the page, when it is not held by a finger. */
export const PAGER_MARK = "duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)]";

interface Beside<T> {
	/** It was open and slides away, with what it showed then. */
	leaving: boolean;
	page: T;
	/** -1 when it lies to the left of the open page, 1 to the right. */
	side: number;
}

export interface Pane<T> {
	leaving: boolean;
	page: T;
	/** 0 for the open page. */
	side: number;
}

const still = (): boolean =>
	window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function usePager<T extends string>({
	enabled,
	onPage,
	page,
	pages,
	startAt,
}: {
	/** Off, the pages change at once, as on a desktop. */
	enabled: boolean;
	onPage: (page: T) => void;
	/** The page that is open; it may follow `onPage` a little later. */
	page: T;
	/** Every page, from left to right. */
	pages: readonly T[];
	/** How far down a page that comes in is scrolled. */
	startAt: (page: T) => number;
}): {
	mark: RefObject<HTMLSpanElement | null>;
	/** The open page: ahead of `page` until that one has followed. */
	open: T;
	panes: Pane<T>[];
	/** Opens a page, as a tap on its tab does. */
	to: (page: T) => void;
	/** The element that holds the panes, each with its page as `data-pane`. */
	track: RefObject<HTMLDivElement | null>;
} {
	const mark = useRef<HTMLSpanElement>(null);
	const track = useRef<HTMLDivElement>(null);
	const slide = useRef<Animation | undefined>(undefined);
	const [open, setOpen] = useState(page);
	const [seen, setSeen] = useState(page);
	const [beside, setBeside] = useState<Beside<T> | undefined>(undefined);
	if (page !== seen) {
		setSeen(page);
		setOpen(page);
	}

	// The page that comes in starts where the reader left it.
	const coming = beside?.leaving ? open : beside?.page;
	// biome-ignore lint/correctness/useExhaustiveDependencies: only when a page comes in
	useLayoutEffect(() => {
		if (!coming) {
			return;
		}
		const pane = track.current?.querySelector(`[data-pane="${coming}"]`);
		if (pane) {
			pane.scrollTop = startAt(coming);
		}
	}, [coming]);

	const width = () => track.current?.clientWidth || 1;
	const hold = (moved: number) => {
		if (track.current) {
			track.current.style.transform = `translateX(${moved}px)`;
		}
		// Past the ends the page gives way, and the mark stays on its bar.
		const at = Math.min(
			pages.length - 1,
			Math.max(0, pages.indexOf(open) - moved / width())
		);
		mark.current?.style.setProperty("transition", "none");
		mark.current?.style.setProperty("--tab-at", String(at));
	};
	/** Ends a slide where it is now; returns how far that is from its place. */
	const halt = (): number => {
		const run = slide.current;
		slide.current = undefined;
		if (!(run && track.current)) {
			return 0;
		}
		const { transform } = getComputedStyle(track.current);
		run.cancel();
		return transform === "none" ? 0 : new DOMMatrix(transform).m41;
	};
	/** Slides the open page to its place from `moved` pixels beside it. */
	const rest = (moved: number) => {
		mark.current?.style.removeProperty("transition");
		mark.current?.style.removeProperty("--tab-at");
		const box = track.current;
		if (!box) {
			return;
		}
		box.style.removeProperty("transform");
		const run = box.animate(
			[{ transform: `translateX(${moved}px)` }, { transform: "translateX(0)" }],
			still() ? 0 : SLIDE
		);
		slide.current = run;
		run.onfinish = () => {
			if (slide.current === run) {
				slide.current = undefined;
				setBeside(undefined);
			}
		};
	};
	/** `moved`: how far a finger has already taken the open page. */
	const to = (next: T, moved = 0) => {
		const step = Math.sign(pages.indexOf(next) - pages.indexOf(open));
		if (!(enabled && step && track.current)) {
			onPage(next);
			return;
		}
		halt();
		flushSync(() => {
			setBeside({ leaving: true, page: open, side: -step });
			setOpen(next);
		});
		rest(step * width() + moved);
		onPage(next);
	};

	// A finger on the screen outlives a render.
	const latest = useRef({ halt, hold, open, rest, to });
	useLayoutEffect(() => {
		latest.current = { halt, hold, open, rest, to };
	});

	useEffect(() => {
		const box = track.current?.parentElement;
		if (!(enabled && box)) {
			return;
		}
		const ends = new AbortController();
		/** The page a move of the content shows; undefined past the ends. */
		const shownBy = (moved: number): T | undefined => {
			const step = stepOf(moved);
			return step
				? pages[pages.indexOf(latest.current.open) + step]
				: undefined;
		};
		const onStart = (start: TouchEvent) => {
			const [touch] = start.touches;
			const { target } = start;
			if (
				start.touches.length !== 1 ||
				!touch ||
				touch.clientX <= EDGE_PX ||
				touch.clientX >= window.innerWidth - EDGE_PX ||
				!(target instanceof Element)
			) {
				return;
			}
			const pane = target.closest("[data-pane]") ?? box;
			if (underTouch(target, pane).sideways) {
				return;
			}
			const { clientX: x, clientY: y } = touch;
			const moves: { at: number; time: number }[] = [];
			/** Where the finger took the page, and how far that page was then. */
			let held: { from: number; x: number } | undefined;
			let moved = 0;
			const touched = new AbortController();
			ends.signal.addEventListener("abort", () => touched.abort(), {
				signal: touched.signal,
			});
			const letGo = (step: number) => {
				touched.abort();
				if (!held) {
					return;
				}
				const next = step
					? pages[pages.indexOf(latest.current.open) + step]
					: undefined;
				if (next) {
					latest.current.to(next, moved);
				} else {
					latest.current.rest(moved);
				}
			};
			/** Takes the page once the finger goes sideways. */
			const take = (finger: Touch): typeof held => {
				const wide = Math.abs(finger.clientX - x);
				const high = Math.abs(finger.clientY - y);
				if (Math.max(wide, high) < TAP_PX) {
					return;
				}
				// Up and down scrolls the page or pulls the drawer.
				if (wide <= high || picksText(box)) {
					touched.abort();
					return;
				}
				// It starts under the finger, without a jump.
				return { from: latest.current.halt(), x: finger.clientX };
			};
			const show = (next: T, side: number) =>
				flushSync(() =>
					setBeside((was) =>
						was?.page === next && !was.leaving
							? was
							: { leaving: false, page: next, side }
					)
				);
			const onMove = (event: TouchEvent) => {
				const [finger] = event.touches;
				if (!finger || event.touches.length > 1) {
					letGo(0);
					return;
				}
				held ??= take(finger);
				if (!held) {
					return;
				}
				if (event.cancelable) {
					event.preventDefault();
				}
				moves.push({ at: finger.clientX, time: event.timeStamp });
				const way = held.from + finger.clientX - held.x;
				const next = shownBy(way);
				if (next) {
					show(next, stepOf(way));
				}
				moved = givenWay(way, Boolean(next));
				latest.current.hold(moved);
			};
			// On the touched element itself: one that is replaced meanwhile still gets them.
			const options = { signal: touched.signal };
			target.addEventListener("touchmove", onMove as EventListener, {
				...options,
				passive: false,
			});
			target.addEventListener(
				"touchend",
				(event) =>
					letGo(
						pageStep(
							moved,
							speedOf(moves, event.timeStamp),
							track.current?.clientWidth ?? 0
						)
					),
				options
			);
			target.addEventListener("touchcancel", () => letGo(0), options);
		};
		box.addEventListener("touchstart", onStart, {
			passive: true,
			signal: ends.signal,
		});
		return () => ends.abort();
	}, [enabled, pages]);

	return {
		mark,
		open,
		panes: pages.flatMap((item): Pane<T>[] => {
			if (item === open) {
				return [{ leaving: false, page: item, side: 0 }];
			}
			return beside && item === beside.page ? [beside] : [];
		}),
		to,
		track,
	};
}
