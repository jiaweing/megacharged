"use client";

import { useSyncExternalStore } from "react";

/** The zone never changes while a page is open, so there is nothing to hear. */
const subscribe = () => () => undefined;

const browserZone = (): string =>
	Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/**
 * The reader's own time zone, such as "Asia/Singapore", taken from the
 * browser. The server and the first render say UTC (they cannot know), and
 * the page switches right after it hydrates, so no mismatch is reported.
 */
export function useTimeZone(): string {
	return useSyncExternalStore(subscribe, browserZone, () => "UTC");
}
