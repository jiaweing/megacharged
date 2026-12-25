import type { EntityKind } from "@mocodb/game-data/kinds";

import { type PanelRoute, panelPath } from "./panel-path";
import { isVersionRoute, type PanelTab } from "./panel-state";

/**
 * Where a panel starts. The tabs, the menu and every list share one
 * scrolling box, so each needs a name of its own to keep its place by.
 */

/** The name of what the panel shows: its address, or its tab on the map. */
export function panelName({
	browseKind,
	route,
	tab,
}: {
	browseKind?: EntityKind;
	route: PanelRoute;
	tab: PanelTab;
}): string {
	if (tab !== "browse") {
		return tab;
	}
	if (isVersionRoute(route)) {
		return panelPath(route);
	}
	return panelPath(
		browseKind ? { kind: browseKind, view: "kind" } : { view: "browse" }
	);
}

/** Steps from the menu: a tab or the menu 0, a list 1, one game version 2. */
function depthOf(name: string): number {
	const parts = name.split("/").filter(Boolean);
	if (!name.startsWith("/")) {
		return 0;
	}
	return parts[0] === "patches" ? parts.length : parts.length - 1;
}

/**
 * Does the panel start at its top? A list that was just opened does. The
 * one a reader goes back to is where it was left, and so are the menu and
 * the tabs.
 */
export function startsAtTop(from: string, to: string): boolean {
	const depth = depthOf(to);
	return from !== to && depth > 0 && depth >= depthOf(from);
}
