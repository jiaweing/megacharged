"use client";

import {
	type FocusEvent,
	type PointerEvent,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";

import { InViewContext } from "./in-view";

/**
 * When a record card wants its live model: while a mouse or pen rests on it
 * (after a short pause, so sweeping across a list loads nothing), while it
 * has keyboard focus, or on a phone while it is the card in view
 * (in-view.ts). A tap does not count: on a phone a tap selects.
 */

/** The pointer must rest this long on a card before its model loads. */
export const HOVER_DELAY_MS = 140;

export interface LiveTrigger {
	/** Spread on the card's focusable element. */
	bind: {
		onBlur: (event: FocusEvent<HTMLElement>) => void;
		onFocus: (event: FocusEvent<HTMLElement>) => void;
		onPointerEnter: (event: PointerEvent<HTMLElement>) => void;
		onPointerLeave: (event: PointerEvent<HTMLElement>) => void;
	};
	/** Ref of the element the in-view picker follows. */
	viewRef: (element: HTMLElement | null) => void;
	wanted: boolean;
}

const keyboardFocus = (element: Element): boolean => {
	try {
		return element.matches(":focus-visible");
	} catch {
		// A browser without :focus-visible: any focus counts.
		return true;
	}
};

export function useLiveTrigger(): LiveTrigger {
	const picker = useContext(InViewContext);
	const [hovered, setHovered] = useState(false);
	const [focused, setFocused] = useState(false);
	const [inView, setInView] = useState(false);
	const [element, setElement] = useState<HTMLElement | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

	useEffect(() => () => clearTimeout(timer.current), []);

	useEffect(() => {
		if (!(picker && element)) {
			setInView(false);
			return;
		}
		return picker.watch(element, setInView);
	}, [element, picker]);

	return {
		bind: {
			onBlur: () => setFocused(false),
			onFocus: (event) => setFocused(keyboardFocus(event.currentTarget)),
			onPointerEnter: (event) => {
				if (event.pointerType === "touch") {
					return;
				}
				clearTimeout(timer.current);
				timer.current = setTimeout(() => setHovered(true), HOVER_DELAY_MS);
			},
			onPointerLeave: () => {
				clearTimeout(timer.current);
				setHovered(false);
			},
		},
		viewRef: setElement,
		wanted: hovered || focused || inView,
	};
}
