"use client";

import { useEffect, useRef } from "react";

/**
 * Esc closes the map's own panels: the phone sheet, the pin card and the
 * record panel beside the map. Only the newest open one closes per press, as
 * with stacked dialogs. A menu, popover or drawer that is open takes Esc
 * first (it closes itself), and so does a text field (the search clears).
 */

const OVERLAY_OPEN = [
	'[data-slot="drawer-content"]',
	'[data-slot="dialog-content"]',
	'[data-slot="popover-content"]',
	'[data-slot="dropdown-menu-content"]',
	".moco-pile-list",
].join(", ");

const TYPING = "input, textarea, select, [contenteditable='true']";

const open: { current: () => void }[] = [];

function onKeyDown(event: KeyboardEvent) {
	if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) {
		return;
	}
	const target = event.target instanceof Element ? event.target : null;
	if (target?.closest(TYPING) || document.querySelector(OVERLAY_OPEN)) {
		return;
	}
	const newest = open.at(-1);
	if (newest) {
		event.preventDefault();
		newest.current();
	}
}

/** Closes the panel on Esc while `active`; the newest open panel goes first. */
export function useEscapeClose(onClose: () => void, active = true) {
	const latest = useRef(onClose);
	latest.current = onClose;

	useEffect(() => {
		if (!active) {
			return;
		}
		const entry = { current: () => latest.current() };
		open.push(entry);
		if (open.length === 1) {
			window.addEventListener("keydown", onKeyDown);
		}
		return () => {
			const index = open.indexOf(entry);
			if (index >= 0) {
				open.splice(index, 1);
			}
			if (open.length === 0) {
				window.removeEventListener("keydown", onKeyDown);
			}
		};
	}, [active]);
}
