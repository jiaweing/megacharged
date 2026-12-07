import { type EntityKind, KIND_INFO } from "@mocodb/game-data/kinds";

import { CREATURES, PLACES } from "@/lib/map/entry-links";
import type { Stage, StageGroup } from "@/lib/map/model";

import type { PanelRoute } from "./panel-path";

/**
 * Pure logic of the one map screen's panels: what an address shows beside
 * the map, where a record opens and where a closing record goes back to.
 */

export type PanelTab = "legend" | "browse";

/** What opens a record: a list card, a search hit, a link inside another record. */
export interface RecordRef {
	/** The game's key of the record, when the caller knows it: finds it on the open map. */
	key?: string;
	kind: EntityKind;
	name?: string;
	slug: string;
}

/** Game versions are worth a panel once there are two to compare. */
export const hasHistory = (versions: readonly unknown[]): boolean =>
	versions.length > 1;

/** True on the addresses of the game versions panel. */
export const isVersionRoute = (route: PanelRoute): boolean =>
	route.view === "versions" || route.view === "version";

/** True on the addresses that show the browse lists, on a phone as a sheet. */
export const isBrowseRoute = (route: PanelRoute): boolean =>
	route.view === "browse" || route.view === "kind" || isVersionRoute(route);

/**
 * The tab and the list the panel shows. While a record is open the reader's
 * own tab holds (`recordTab`), and the list is the one the record came from.
 */
export function panelOf(
	route: PanelRoute,
	recordTab: PanelTab,
	cameFrom: EntityKind | undefined
): { browseKind?: EntityKind; tab: PanelTab } {
	if (route.view === "record") {
		return { browseKind: cameFrom ?? route.kind, tab: recordTab };
	}
	if (route.view === "kind") {
		return { browseKind: route.kind, tab: "browse" };
	}
	return { tab: isBrowseRoute(route) ? "browse" : "legend" };
}

/**
 * Where a record is, seen from the open map. `inPlace`: it opens without
 * loading another map, because it is on this one, is this one, or has no
 * place at all (gear, quests).
 */
export function placeOf(
	stage: Stage,
	ref: RecordRef
): { group?: StageGroup; inPlace: boolean } {
	const groupId = ref.key ? `${ref.kind}:${ref.key}` : undefined;
	const group = stage.groups.find((item) => item.id === groupId);
	const isStage =
		stage.entry.kind === ref.kind && stage.entry.slug === ref.slug;
	const placed =
		CREATURES.includes(ref.kind) ||
		PLACES.includes(ref.kind) ||
		ref.kind === "campaign";
	return { group, inPlace: !placed || Boolean(group) || isStage };
}

/** The address a closing record goes back to. */
export function closeTarget({
	browseKind,
	fromVersion,
	recordTab,
}: {
	browseKind?: EntityKind;
	/** The game version the record was opened from. */
	fromVersion?: string;
	recordTab: PanelTab;
}): PanelRoute {
	if (fromVersion) {
		return { version: fromVersion, view: "version" };
	}
	if (recordTab === "browse" && browseKind) {
		return { kind: browseKind, view: "kind" };
	}
	return { view: "map" };
}

/** The browser tab's title for an address; undefined while a record's name loads. */
export function titleOf(
	route: PanelRoute,
	recordName: string | undefined
): string | undefined {
	switch (route.view) {
		case "record":
			return recordName
				? `${recordName} (${KIND_INFO[route.kind].label}) | mocodb`
				: undefined;
		case "kind":
			return `${KIND_INFO[route.kind].plural} | mocodb`;
		case "browse":
			return "Browse | mocodb";
		case "versions":
			return "Game versions | mocodb";
		case "version":
			return `Version ${route.version} | mocodb`;
		default:
			return "mocodb, the unofficial mo.co field guide";
	}
}

/** Which phone sheet is up: the open record wins over the panel. */
export function phoneSheetOf(
	phone: boolean,
	record: boolean,
	panel: boolean
): "panel" | "record" | undefined {
	if (!phone) {
		return;
	}
	if (record) {
		return "record";
	}
	return panel ? "panel" : undefined;
}
