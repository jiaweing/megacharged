"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";

import { SETTLED_MS } from "@/lib/use-late-part";

/**
 * The panels a first view may not show: a record, the game versions, the
 * daily jobs, a phone's list of a pile. Their code is not in the page's first
 * script. A page that opens on one of them loads it with the page; any other
 * fetches them once it has settled (usePanelParts), so a press still opens
 * them at once.
 */

// Each import stands inside its dynamic(): Next reads it there to send the
// script of a panel the page opens on along with the page.
export const RecordPanel = dynamic(() =>
	import("@/components/screen/record-panel").then((parts) => parts.RecordPanel)
);
export const VersionView = dynamic(() =>
	import("@/components/screen/version-view").then((parts) => parts.VersionView)
);
export const VersionList = dynamic(() =>
	import("@/components/screen/versions-list").then((parts) => parts.VersionList)
);
export const DailyJobs = dynamic(() =>
	import("./daily-jobs").then((parts) => parts.DailyJobs)
);
export const PhoneList = dynamic(() =>
	import("./pile-drawer").then((parts) => parts.PhoneList)
);

/** Fetches the code of every panel once the page has settled. */
export function usePanelParts(): void {
	useEffect(() => {
		const timer = setTimeout(() => {
			Promise.all([
				import("@/components/screen/record-panel"),
				import("@/components/screen/version-view"),
				import("@/components/screen/versions-list"),
				import("./daily-jobs"),
				import("./pile-drawer"),
				// What draws the shape of a panel whose data is still on its way.
				import("@/components/drawn-shape"),
			]).catch(() => {
				// Offline, or a new build is out: the panel asks again when it opens.
			});
		}, SETTLED_MS);
		return () => clearTimeout(timer);
	}, []);
}
