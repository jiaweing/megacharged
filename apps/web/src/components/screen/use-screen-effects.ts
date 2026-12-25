"use client";

import { type RefObject, useEffect, useMemo, useRef } from "react";

import type { Insets, StageHandle } from "@/components/map/map-stage";
import { addressOf, splitQuery } from "@/lib/list/list-address";
import { type ViewState, writeLink } from "@/lib/map/model";
import { type PanelRoute, readPanelPath } from "@/lib/screen/panel-path";
import { titleOf } from "@/lib/screen/panel-state";

import type { SheetStop } from "./sheet";

/** Height of the top bar and of a sheet at its lowest stop, in pixels. */
const BAR_PX = 48;
const SHEET_PEEK_PX = 108;

/**
 * Keeps the address in step with the screen, without a page load. The path
 * is the panel's; of the query string only the map's own state is written.
 * A list's search and filters stay as they are while the list is open
 * (use-kind-list.ts writes those).
 */
export function useAddressSync({
	area,
	focus,
	home,
	jobs = false,
	marker,
	pathname,
	paused = false,
	record,
	view,
}: {
	/** The open map's name in the address. */
	area: string;
	focus?: string;
	/** The open map is the one "/" shows. */
	home: boolean;
	/** The panel shows the map's daily jobs: the address keeps it, so a shared link opens them. */
	jobs?: boolean;
	marker?: string;
	/** The router's path: runs the sync again once the router has a new one. */
	pathname: string;
	/**
	 * A page change is on its way. Writing the address now would replace the
	 * one it goes to: the router follows `replaceState`, so the page change
	 * is dropped. On a phone a record's sheet moves the map at once, which
	 * used to cancel every search pick of another map.
	 */
	paused?: boolean;
	/** A record is open: its address always names the map. */
	record: boolean;
	view?: ViewState;
}) {
	// biome-ignore lint/correctness/useExhaustiveDependencies: `pathname` runs this again once the router has the new path
	useEffect(() => {
		if (paused) {
			return;
		}
		const untouched = !(focus || jobs || marker || view) && home && !record;
		const query = untouched
			? ""
			: writeLink({
					area,
					focus,
					marker,
					// Filters and settings are the reader's own, kept in the browser for every map.
					off: [],
					tab: jobs ? "jobs" : undefined,
					view,
				});
		// The path in the address bar, not the router's: right after a panel
		// change the router still holds the old one, and writing that back
		// would undo it.
		const path = window.location.pathname;
		const { search } = window.location;
		const list =
			readPanelPath(path).view === "kind" ? splitQuery(search).list : "";
		const url = addressOf(path, query, list);
		if (url !== `${path}${search}`) {
			window.history.replaceState(null, "", url);
		}
	}, [area, focus, home, jobs, marker, pathname, paused, record, view]);
}

/** A panel opened without a page load still names the browser tab. */
export function useScreenTitle(route: PanelRoute, recordName?: string) {
	useEffect(() => {
		const title = titleOf(route, recordName);
		if (title) {
			document.title = title;
		}
	}, [recordName, route]);
}

/**
 * Phone: the part of the map a sheet covers, as insets for the map, so a fit
 * lands above the sheet. A sheet that comes up or changes size brings what
 * is picked back into the part of the map still in view; with nothing
 * picked, a record's sheet shows its whole map above it. A sheet that steps
 * down to its lowest stop under a picked pin shows that pin clear of its
 * card, which sits on top of the sheet there.
 */
export function useSheetFit({
	focusIds,
	keepFirstView,
	recordId,
	revealPicked,
	selectedId,
	sheetStop,
	stageRef,
}: {
	/** The markers of the picked group, when one is picked. */
	focusIds: () => string[] | undefined;
	/** The link carried its own view: it holds when the screen first opens. */
	keepFirstView: boolean;
	recordId?: string;
	/** Brings the picked pin into view with room for its card. */
	revealPicked: (id: string) => void;
	selectedId?: string;
	/** The height the sheet rests at; undefined with no sheet up. */
	sheetStop?: SheetStop;
	stageRef: RefObject<StageHandle | null>;
}): Insets {
	const insets = useMemo((): Insets => {
		let bottom = 0;
		if (sheetStop === "peek") {
			bottom = SHEET_PEEK_PX;
		} else if (sheetStop) {
			bottom = Math.round((window.innerHeight - BAR_PX) / 2);
		}
		return { bottom, left: 0, right: 0, top: 0 };
	}, [sheetStop]);

	const keepView = useRef(keepFirstView);
	// biome-ignore lint/correctness/useExhaustiveDependencies: follows the sheet, not the pick
	useEffect(() => {
		const ids = focusIds();
		const wholeMap = Boolean(recordId) && !selectedId;
		const pinId = sheetStop === "peek" ? selectedId : undefined;
		if (!(sheetStop && (ids || wholeMap || pinId))) {
			return;
		}
		if (keepView.current) {
			keepView.current = false;
			return;
		}
		const frame = requestAnimationFrame(() =>
			pinId ? revealPicked(pinId) : stageRef.current?.fit(ids)
		);
		return () => cancelAnimationFrame(frame);
	}, [recordId, sheetStop]);

	return insets;
}
