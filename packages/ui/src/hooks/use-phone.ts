"use client";

import { useSyncExternalStore } from "react";

/**
 * A phone: narrower than Tailwind's `md` (48rem, 768 px), the width where the
 * site's own layout turns into its phone layout, or a phone on its side (a
 * touch screen under 32rem tall). iPads and desktops match neither, so they
 * keep their popovers, menus and side panels.
 */
export const PHONE_QUERY =
	"(max-width: 47.99rem), (pointer: coarse) and (max-height: 31.99rem)";

const subscribe = (onChange: () => void): (() => void) => {
	const query = window.matchMedia(PHONE_QUERY);
	query.addEventListener("change", onChange);
	return () => query.removeEventListener("change", onChange);
};

const onPhone = (): boolean => window.matchMedia(PHONE_QUERY).matches;

/**
 * Is the page on a phone? The server and the first render say no (they
 * cannot know), and a phone switches right after it hydrates, so a phone
 * never sees a mismatch warning.
 */
export function usePhone(): boolean {
	return useSyncExternalStore(subscribe, onPhone, () => false);
}
