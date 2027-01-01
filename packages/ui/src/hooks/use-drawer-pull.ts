"use client";

import {
	CLOSED,
	pullsDrawer,
	restingAt,
	TAP_PX,
} from "@mocodb/ui/lib/drawer-pull";
import { type UnderTouch, underTouch } from "@mocodb/ui/lib/touch-owner";
import { useEffect, useRef } from "react";

/**
 * Pulling a phone drawer with a finger, for every drawer and for the map's
 * own sheets: it follows the finger between its heights, rests at one of
 * them, and goes away when it is pulled off the bottom.
 *
 * While it is pulled the card carries `data-pulling`, its height inline and,
 * under its lowest height, `--drawer-pull`: how far it has slid down. At rest
 * all three are gone and the card's own classes say how tall it is, so those
 * also draw the slide to the new height.
 */

/** The grab bar's box: a pull from it always moves the drawer. */
const GRIP = "[data-drawer-grip]";
/** The fields a phone's keyboard comes up for. */
const TYPED_IN =
	"textarea, [contenteditable='true'], input:not([type='button'], [type='checkbox'], [type='color'], [type='file'], [type='radio'], [type='range'], [type='reset'], [type='submit'])";
/** The finger's speed is that of its last moves, this far back. */
const SPEED_MS = 100;
/** A mouse that lets go of the grab bar also clicks it, right after. */
const CLICK_MS = 50;

interface Pull {
	from: number;
	grip: boolean;
	heights: readonly number[];
	/** The last places of the finger, oldest first. */
	moves: { time: number; y: number }[];
	/** It has moved further than a tap. */
	pulled: boolean;
	/** Undefined until the first move says whose touch it is. */
	takes?: boolean;
	under: UnderTouch;
	x: number;
	y: number;
}

/** Text picked inside the card: the finger moves its handles. */
function picksText(card: Element): boolean {
	const picked = window.getSelection();
	return Boolean(
		picked && !picked.isCollapsed && card.contains(picked.anchorNode)
	);
}

const speedOf = (moves: Pull["moves"], now: number): number => {
	const recent = moves.filter(({ time }) => now - time <= SPEED_MS);
	const [first] = recent;
	const last = recent.at(-1);
	return first && last && last.time > first.time
		? (first.y - last.y) / (last.time - first.time)
		: 0;
};

export function useDrawerPull({
	anywhere,
	card,
	heights,
	onRest,
	onType,
}: {
	/** The whole card is pulled, not only its grab bar. */
	anywhere: boolean;
	card: HTMLElement | null;
	/** The heights the card can rest at now, in pixels, lowest first. */
	heights: () => readonly number[];
	/** Let go: the index of the height it rests at, or CLOSED. */
	onRest: (index: number) => void;
	/** A text field inside has the focus: the keyboard is coming. */
	onType: () => void;
}): {
	/** False for the click that ends a pull of the grab bar with a mouse. */
	isTap: () => boolean;
} {
	const now = useRef({ anywhere, heights, onRest, onType });
	useEffect(() => {
		now.current = { anywhere, heights, onRest, onType };
	});
	const pulledAt = useRef(Number.NEGATIVE_INFINITY);

	useEffect(() => {
		if (!card) {
			return;
		}
		const ends = new AbortController();
		const { signal } = ends;
		let pull: Pull | undefined;

		const letGo = () => {
			card.removeAttribute("data-pulling");
			card.style.removeProperty("height");
			card.style.removeProperty("--drawer-pull");
		};
		const begin = (target: EventTarget | null, x: number, y: number) => {
			pull = undefined;
			if (!(target instanceof Element)) {
				return;
			}
			const grip = Boolean(target.closest(GRIP));
			if (!(grip || now.current.anywhere)) {
				return;
			}
			pull = {
				from: card.getBoundingClientRect().height,
				grip,
				heights: now.current.heights(),
				moves: [],
				pulled: false,
				under: underTouch(target, card),
				x,
				y,
			};
		};
		const takes = (at: Pull, x: number, y: number): boolean => {
			if (at.grip) {
				return true;
			}
			const { list, upright } = at.under;
			return (
				!(upright || picksText(card)) &&
				pullsDrawer(x - at.x, y - at.y, {
					full: at.from >= (at.heights.at(-1) ?? 0) - 1,
					scrolled: list?.scrollTop,
				})
			);
		};
		const move = (at: Pull, y: number, time: number) => {
			at.moves.push({ time, y });
			if (!at.pulled && Math.abs(y - at.y) < TAP_PX) {
				return;
			}
			at.pulled = true;
			const lowest = at.heights[0] ?? 0;
			const height = Math.min(at.heights.at(-1) ?? 0, at.from + at.y - y);
			card.setAttribute("data-pulling", "");
			card.style.height = `${Math.max(lowest, height)}px`;
			card.style.setProperty(
				"--drawer-pull",
				`${Math.max(0, lowest - height)}px`
			);
		};
		const end = (time: number) => {
			const at = pull;
			pull = undefined;
			if (!at?.pulled) {
				return;
			}
			pulledAt.current = performance.now();
			const y = at.moves.at(-1)?.y ?? at.y;
			const rest = restingAt(
				Math.min(at.heights.at(-1) ?? 0, at.from + at.y - y),
				speedOf(at.moves, time),
				at.heights
			);
			if (rest === CLOSED) {
				// It slides on from where the finger left it.
				card.removeAttribute("data-pulling");
			} else {
				letGo();
			}
			now.current.onRest(rest);
		};

		const onTouchStart = (event: TouchEvent) => {
			const [touch] = event.touches;
			if (event.touches.length !== 1 || !touch) {
				// A second finger: the drawer goes back to where it was.
				pull = undefined;
				letGo();
				return;
			}
			begin(event.target, touch.clientX, touch.clientY);
		};
		const onTouchMove = (event: TouchEvent) => {
			const [touch] = event.touches;
			if (!(pull && touch) || pull.takes === false) {
				return;
			}
			const { clientX: x, clientY: y } = touch;
			if (pull.takes === undefined) {
				const moved = Math.max(Math.abs(x - pull.x), Math.abs(y - pull.y));
				// On a row that slides, a finger's first shake says nothing yet.
				if (moved === 0 || (pull.under.sideways && moved < TAP_PX)) {
					return;
				}
				// The browser asks once, here: what is not stopped now scrolls.
				pull.takes = event.cancelable && takes(pull, x, y);
				if (!pull.takes) {
					return;
				}
				// A browser may hold back the first few pixels; the drawer
				// starts under the finger, without a jump.
				pull.y = y;
			}
			if (event.cancelable) {
				event.preventDefault();
			}
			move(pull, y, event.timeStamp);
		};
		const onTouchEnd = (event: TouchEvent) => end(event.timeStamp);

		// A mouse or a pen on the grab bar.
		const onPointerDown = (event: PointerEvent) => {
			if (
				event.pointerType === "touch" ||
				event.button !== 0 ||
				!(event.target instanceof Element && event.target.closest(GRIP))
			) {
				return;
			}
			begin(event.target, event.clientX, event.clientY);
			const held = new AbortController();
			signal.addEventListener("abort", () => held.abort(), {
				signal: held.signal,
			});
			const options = { signal: held.signal };
			const onUp = (up: PointerEvent) => {
				held.abort();
				end(up.timeStamp);
			};
			window.addEventListener(
				"pointermove",
				(at) => {
					if (pull) {
						move(pull, at.clientY, at.timeStamp);
					}
				},
				options
			);
			window.addEventListener("pointerup", onUp, options);
			window.addEventListener("pointercancel", onUp, options);
		};
		const onFocusIn = (event: FocusEvent) => {
			if (event.target instanceof Element && event.target.matches(TYPED_IN)) {
				now.current.onType();
			}
		};

		card.addEventListener("touchstart", onTouchStart, {
			passive: true,
			signal,
		});
		card.addEventListener("touchmove", onTouchMove, { passive: false, signal });
		card.addEventListener("touchend", onTouchEnd, { signal });
		card.addEventListener("touchcancel", onTouchEnd, { signal });
		card.addEventListener("pointerdown", onPointerDown, { signal });
		card.addEventListener("focusin", onFocusIn, { signal });
		return () => ends.abort();
	}, [card]);

	return {
		isTap: () => performance.now() - pulledAt.current > CLICK_MS,
	};
}
