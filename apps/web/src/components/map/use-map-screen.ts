"use client";

import type { EntityKind } from "@mocodb/game-data/kinds";
import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import type { RecordActions } from "@/components/screen/record-panel";
import { useWideScreen } from "@/components/screen/screen-parts";
import type { SheetStop } from "@/components/screen/sheet";
import { usePanelScroll } from "@/components/screen/use-panel-scroll";
import {
	useAddressSync,
	useScreenTitle,
	useSheetFit,
} from "@/components/screen/use-screen-effects";
import { addressOf, splitQuery, writeList } from "@/lib/list/list-address";
import { recallList } from "@/lib/list/list-memory";
import { besideRecord, holdRow } from "@/lib/list/list-row";
import {
	type Atlas,
	CATEGORIES,
	type LinkState,
	type Stage,
	type StageGroup,
	type ViewState,
	writeLink,
} from "@/lib/map/model";
import { markersOfGroup } from "@/lib/map/record-markers";
import type { ScreenSeed } from "@/lib/screen/load";
import {
	type PanelRoute,
	panelPath,
	readPanelPath,
} from "@/lib/screen/panel-path";
import { panelName } from "@/lib/screen/panel-scroll";
import {
	closeTarget,
	isBrowseRoute,
	type PanelTab,
	panelOf,
	phoneSheetOf,
	placeOf,
	type RecordRef,
} from "@/lib/screen/panel-state";
import { prefetchEntity, useEntity } from "@/lib/screen/use-entity";

import type { Insets, StageHandle } from "./map-stage";
import { useDailyJobs } from "./use-daily-jobs";
import { useMapFilters } from "./use-map-filters";
import { useMapSettings } from "./use-map-settings";
import { useMapTrail } from "./use-map-trail";

/**
 * The state and the moves of the one map screen (map-app.tsx draws it): what
 * the map shows and has picked, which panel and sheet are open, the record
 * the address names, and every action the panels, the map and the search
 * call. The path says what is open beside the map, the query string what the
 * map shows.
 */

const WIDE = "(min-width: 64rem)";
/** Room a marker needs around it so its card is not cut off. */
const cardRoom = (): Partial<Insets> =>
	window.matchMedia(WIDE).matches
		? { bottom: 48, left: 190, right: 190, top: 520 }
		: { bottom: 380, left: 48, right: 48, top: 96 };

/** Time for the Jobs tab to come up before an area's jobs scroll into view. */
const JOBS_SCROLL_MS = 150;

/**
 * The height the phone sheet that is up rests at. One pulled up over the
 * whole map counts as half, so the map under it stays as it was.
 */
const stopOf = (
	sheet: "panel" | "record" | undefined,
	panel: SheetStop,
	record: SheetStop
): SheetStop | undefined => {
	if (!sheet) {
		return;
	}
	const stop = sheet === "record" ? record : panel;
	return stop === "full" ? "half" : stop;
};

/**
 * The record the address names; the one the page was opened with shows at
 * once. `goingTo`: a record of another map, open while that map loads.
 */
function useOpenRecord(
	route: PanelRoute,
	seed?: ScreenSeed,
	goingTo?: RecordRef
) {
	let recordRef: { kind: EntityKind; slug: string } | undefined;
	if (goingTo) {
		recordRef = { kind: goingTo.kind, slug: goingTo.slug };
	} else if (route.view === "record") {
		recordRef = { kind: route.kind, slug: route.slug };
	}
	const seeded = seed?.entity;
	const matches = Boolean(
		recordRef &&
			seeded &&
			seeded.kind === recordRef.kind &&
			seeded.slug === recordRef.slug
	);
	const record = useEntity(recordRef, matches ? seeded : undefined);
	return { record, recordRef };
}

export function useMapScreen({
	atlas,
	link,
	phoneAsks,
	seed,
	stage,
}: {
	atlas: Atlas;
	link: LinkState;
	/** The browser that asked for the page says it is a phone. */
	phoneAsks: boolean;
	seed?: ScreenSeed;
	stage: Stage;
}) {
	const router = useRouter();
	const pathname = usePathname();
	const route = useMemo(() => readPanelPath(pathname), [pathname]);
	const stageRef = useRef<StageHandle | null>(null);
	const panelScroll = useRef<HTMLDivElement>(null);
	const sheetScroll = useRef<HTMLDivElement>(null);
	const recordScroll = useRef<HTMLDivElement>(null);
	const [pending, startTransition] = useTransition();
	// Before the browser has said which, both layouts are in the page and CSS
	// shows one; after that only the one in use is drawn, so a list is never
	// built twice. A browser that says it is a phone gets the phone's alone.
	const wideScreen = useWideScreen();
	const desktop = wideScreen ?? !phoneAsks;
	const phone = wideScreen !== true;

	const filters = useMapFilters(stage);
	const jobs = useDailyJobs(stage);
	const { hidden, offItems, shownMarkers } = filters;
	const options = useMapSettings(stage);
	const { found, settings } = options;
	const [focus, setFocus] = useState(() =>
		stage.groups.some((group) => group.id === link.focus)
			? link.focus
			: undefined
	);
	// The page carries only the markers its first view needs. A pin the
	// address picks that is not among them (Back from another page) stays
	// picked while the rest load, and is let go of if it is not there either.
	const [selectedId, setSelectedId] = useState(() => link.marker);
	const firstMarkers = useRef(stage.markers);
	const waiting = useRef(
		stage.markers.some((marker) => marker.id === link.marker)
			? undefined
			: link.marker
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the map's markers come in
	useEffect(() => {
		const id = waiting.current;
		if (!id || stage.markers === firstMarkers.current) {
			return;
		}
		waiting.current = undefined;
		if (selectedId !== id) {
			return;
		}
		if (!stage.markers.some((marker) => marker.id === id)) {
			setSelectedId(undefined);
		} else if (link.view === undefined) {
			requestAnimationFrame(() => stageRef.current?.reveal(id, cardRoom()));
		}
	}, [stage.markers]);
	const [view, setView] = useState<ViewState | undefined>(link.view);
	const [atlasOpen, setAtlasOpen] = useState(false);
	const [panelOpen, setPanelOpen] = useState(true);
	/** Phone: the legend sheet is up. The browse sheet follows the path. */
	const [legendSheet, setLegendSheet] = useState(link.tab === "jobs");
	const [panelStop, setPanelStop] = useState<SheetStop>("half");
	const [recordStop, setRecordStop] = useState<SheetStop>("half");
	/** The tab shown while a record is open; else the path decides. */
	const [recordTab, setRecordTab] = useState<PanelTab>(link.tab ?? "legend");
	/** The map's own tab, Legend or Jobs, while no list is open. */
	const [mapTab, setMapTab] = useState<PanelTab>(link.tab ?? "legend");
	/** The list to go back to when the open record closes. */
	const [cameFrom, setCameFrom] = useState<EntityKind | undefined>(undefined);
	const [nameHint, setNameHint] = useState<string | undefined>(undefined);
	/** The game version a record was opened from; closing it goes back there. */
	const [fromVersion, setFromVersion] = useState<string | undefined>(undefined);

	/**
	 * A record of another map, open beside this one while that map loads, so
	 * a press shows its record at once. Gone once the map has loaded and the
	 * address names the record.
	 */
	const [goingTo, setGoingTo] = useState<RecordRef | undefined>(undefined);
	useEffect(() => {
		if (!pending) {
			setGoingTo(undefined);
		}
	}, [pending]);

	const { record, recordRef } = useOpenRecord(route, seed, goingTo);
	const recordId = recordRef && `${recordRef.kind}:${recordRef.slug}`;
	const panel = panelOf(route, recordTab, cameFrom);
	const { browseKind } = panel;
	const tab =
		route.view !== "record" && panel.tab === "legend" ? mapTab : panel.tab;
	const browsing = tab === "browse";
	const shownPanel = panelName({ browseKind, route, tab });
	usePanelScroll(shownPanel, panelScroll);
	usePanelScroll(shownPanel, sheetScroll);
	const phonePanel = legendSheet || isBrowseRoute(route);
	const phoneSheet = phoneSheetOf(phone, Boolean(recordRef), phonePanel);

	// Phone: the records beside the open one in its list, ready for a swipe.
	const beside = useMemo(() => besideRecord(recordRef), [recordRef]);
	const ready = phoneSheet === "record" && record.status === "ready";
	useEffect(() => {
		if (!ready) {
			return;
		}
		for (const ref of [beside.next, beside.previous]) {
			if (ref) {
				prefetchEntity(ref);
			}
		}
	}, [beside, ready]);

	// Daily jobs on the map choose the pins; else the legend does.
	const base = jobs.markers ?? shownMarkers;
	// Found markers get no pin when the reader hides them; a picked one stays.
	const pins = useMemo(
		() =>
			settings.hideFound && found.size > 0
				? base.filter(
						(marker) => marker.id === selectedId || !found.has(marker.id)
					)
				: base,
		[base, found, selectedId, settings.hideFound]
	);
	const selected = base.find((marker) => marker.id === selectedId);
	const selectedGroup = stage.groups.find((group) => group.id === selected?.g);
	const idsOf = (group: string): string[] => markersOfGroup(stage, group);

	// Open on what the link points at.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once per opened area
	useEffect(() => {
		if (link.view) {
			return;
		}
		if (selectedId && !waiting.current) {
			stageRef.current?.reveal(selectedId, cardRoom());
		} else if (focus) {
			stageRef.current?.fit(idsOf(focus));
		}
	}, []);

	// A job put on the map or taken off: the map fits the pins of the jobs on it.
	const jobPins = jobs.markers?.map((marker) => marker.id).join(",");
	useEffect(() => {
		if (jobPins) {
			stageRef.current?.fit(jobPins.split(","));
		}
	}, [jobPins]);

	useAddressSync({
		area: stage.param,
		focus,
		home: stage.param === atlas.defaultArea,
		jobs: tab === "jobs",
		marker: selectedId,
		pathname,
		paused: pending,
		record: route.view === "record",
		view,
	});
	useScreenTitle(route, record.entity?.name);

	// Phone: a fit lands above the sheet that is up. Until the browser has
	// said it is a phone, no sheet counts.
	const insets = useSheetFit({
		focusIds: () => (focus ? idsOf(focus) : undefined),
		keepFirstView: Boolean(link.view),
		recordId,
		revealPicked: (id) => stageRef.current?.reveal(id, cardRoom()),
		selectedId,
		sheetStop: stopOf(
			phoneSheetOf(wideScreen === false, Boolean(recordRef), phonePanel),
			panelStop,
			recordStop
		),
		stageRef,
	});
	// Phone: the pin card rests on top of a record's sheet at its lowest stop.
	// Under a taller sheet it stays out of the way, behind it. The sheet
	// floats 8 px off the bottom edge (bottom-2 in sheet.tsx).
	const cardLift =
		phoneSheet === "record" && recordStop === "peek" ? insets.bottom + 8 : 0;

	/**
	 * Changes what is open beside the map: a new history entry, no page load.
	 * A list opens with what was last asked of it; its search and filters are
	 * no other panel's. `instead`: in place of the entry that is open, so Back
	 * still goes to where that one was opened from.
	 */
	const show = (next: PanelRoute, instead = false) => {
		const path = panelPath(next);
		if (path !== window.location.pathname) {
			const { map } = splitQuery(window.location.search);
			const list =
				next.view === "kind" ? writeList(recallList(next.kind)) : "";
			const address = addressOf(path, map, list);
			if (instead) {
				window.history.replaceState(null, "", address);
			} else {
				window.history.pushState(null, "", address);
			}
		}
	};

	/** The open panel's address on another map; a list keeps what is asked of it. */
	const samePanel = (query: string): Route => {
		const { list } = splitQuery(window.location.search);
		return addressOf(window.location.pathname, query, list) as Route;
	};

	const select = (id: string | undefined) => {
		setSelectedId(id);
		if (id) {
			setLegendSheet(false);
			requestAnimationFrame(() => stageRef.current?.reveal(id, cardRoom()));
		}
	};

	/**
	 * A pin pressed on the map. On a phone the sheet that is up makes room for
	 * the pin's card: a record steps down to its lowest stop and the card
	 * rests on it, a list closes.
	 */
	const pressPin = (id: string | undefined) => {
		select(id);
		if (!(id && phone)) {
			return;
		}
		if (recordRef) {
			setRecordStop("peek");
		} else if (isBrowseRoute(route)) {
			show({ view: "map" });
		}
	};

	const pickGroup = (group: string | undefined) => {
		setFocus(group);
		if (!group) {
			return;
		}
		// Picking a thing that is switched off turns it on.
		filters.reveal(group);
		if (selected && selected.g !== group) {
			setSelectedId(undefined);
		}
		setLegendSheet(false);
		const ids = idsOf(group);
		if (ids.length === 1 && ids[0]) {
			select(ids[0]);
			return;
		}
		requestAnimationFrame(() => stageRef.current?.fit(ids));
	};

	const go = (target: { area: string; focus?: string }) => {
		setAtlasOpen(false);
		setLegendSheet(false);
		if (target.area === stage.param) {
			pickGroup(target.focus);
			return;
		}
		const query = writeLink({
			area: target.area,
			focus: target.focus,
			off: [],
		});
		// The path stays: an open record or list comes along to the new map.
		startTransition(() => {
			router.push(samePanel(query));
		});
	};

	/**
	 * Opens a record beside the map. One that is on the open map, or has no
	 * place at all, opens in place and the map stays. A creature or place of
	 * another map loads that map with the record open.
	 */
	const openRecord = (ref: RecordRef, from?: EntityKind) => {
		const { group, inPlace } = placeOf(stage, ref);
		const target: PanelRoute = {
			kind: ref.kind,
			slug: ref.slug,
			view: "record",
		};
		// Opened from a list, the record has others beside it there.
		if (!from) {
			holdRow([]);
		}
		setNameHint(ref.name);
		setFromVersion(route.view === "version" ? route.version : undefined);
		setCameFrom(from);
		setRecordTab(from ? "browse" : "legend");
		setRecordStop("half");
		setLegendSheet(false);
		if (!inPlace) {
			setGoingTo(ref);
			startTransition(() => {
				router.push(panelPath(target) as Route);
			});
			return;
		}
		setGoingTo(undefined);
		show(target);
		if (group) {
			pickGroup(group.id);
		}
	};

	/**
	 * A thing pressed in the legend. It shows only its pins, as before, and
	 * one with a record opens that record beside the map at once, on this map
	 * with no page load. The record takes the pin card's place. On a phone the
	 * record rests at its lowest stop, so the picked pins stay in sight.
	 * Pressing it again shows everything and closes its record.
	 */
	const pickItem = (groupId: string | undefined) => {
		const group = stage.groups.find((item) => item.id === (groupId ?? focus));
		const entry = group?.entry;
		if (!(group && entry)) {
			pickGroup(groupId);
			return;
		}
		const isOpen =
			recordRef?.kind === entry.kind && recordRef.slug === entry.slug;
		if (!groupId) {
			setFocus(undefined);
			if (isOpen) {
				show(closeTarget({ browseKind, fromVersion, recordTab }));
			}
			return;
		}
		if (!isOpen) {
			holdRow([]);
			setNameHint(group.name);
			setFromVersion(undefined);
			setCameFrom(undefined);
			setRecordTab("legend");
			setGoingTo(undefined);
			show({ kind: entry.kind, slug: entry.slug, view: "record" });
		}
		setRecordStop(phone ? "peek" : "half");
		pickGroup(group.id);
		setSelectedId(undefined);
	};

	/** The pointer came to a thing in the legend: its record starts loading. */
	const previewItem = (group: StageGroup) => {
		if (group.entry) {
			prefetchEntity(group.entry);
		}
	};

	/** The map goes back to everything when the record that narrowed it goes. */
	const widenMap = () => {
		const key = record.entity?.key;
		if (recordRef && key && focus === `${recordRef.kind}:${key}`) {
			setFocus(undefined);
		}
	};

	const closeRecord = () => {
		setGoingTo(undefined);
		widenMap();
		show(closeTarget({ browseKind, fromVersion, recordTab }));
	};

	/**
	 * Phone: the record before (-1) or after (1) the open one in the list it
	 * was opened from. The map stays, so going through a list never waits for
	 * one; a record that is on it gets its pins picked.
	 */
	const stepRecord = (step: -1 | 1) => {
		const next = step > 0 ? beside.next : beside.previous;
		if (!next || pending) {
			return;
		}
		setNameHint(next.name);
		setGoingTo(undefined);
		recordScroll.current?.scrollTo({ top: 0 });
		show({ kind: next.kind, slug: next.slug, view: "record" }, true);
		const { group } = placeOf(stage, next);
		if (group) {
			pickGroup(group.id);
			return;
		}
		widenMap();
		setSelectedId(undefined);
	};

	/** Phone: the sheet with the legend, the jobs and the lists goes away. */
	const closePanel = () => {
		setLegendSheet(false);
		setPanelStop("half");
		if (route.view !== "map") {
			show({ view: "map" });
		}
	};

	const pickTab = (next: PanelTab) => {
		if (route.view === "record") {
			setRecordTab(next);
			return;
		}
		if (next === "browse") {
			setPanelStop((stop) => (stop === "peek" ? "half" : stop));
			show({ view: "browse" });
		} else {
			setMapTab(next);
			show({ view: "map" });
			setLegendSheet(true);
		}
	};

	/**
	 * Opens an area's daily jobs in the panel's Jobs tab, from a record that
	 * names them. An area on another map opens that map with the tab up. On a
	 * wide screen the record stays open beside the jobs; on a phone its sheet
	 * gives way to the panel's, where the jobs are ticked off.
	 */
	const openJobs = (area: string) => {
		setAtlasOpen(false);
		const onThisMap =
			area === stage.param ||
			Boolean(stage.places?.some((place) => place.param === area));
		if (!onThisMap) {
			const query = writeLink({ area, off: [], tab: "jobs" });
			const target = phone
				? (addressOf(panelPath({ view: "map" }), query) as Route)
				: samePanel(query);
			startTransition(() => {
				router.push(target);
			});
			return;
		}
		setMapTab("jobs");
		// A story map lists the jobs of all its areas: this area's come into view.
		setTimeout(() => {
			const spots = document.querySelectorAll<HTMLElement>(
				`[data-jobs-place="${area}"]`
			);
			[...spots]
				.find((spot) => spot.offsetParent !== null)
				?.scrollIntoView({ block: "start" });
		}, JOBS_SCROLL_MS);
		if (phone) {
			setGoingTo(undefined);
			show({ view: "map" });
			setPanelStop("half");
			setLegendSheet(true);
			return;
		}
		setRecordTab("jobs");
		setPanelOpen(true);
	};

	const copyLink = async () => {
		try {
			await navigator.clipboard.writeText(window.location.href);
			toast.success("Link copied. It opens this exact view.");
		} catch {
			toast.error("Could not copy. Copy the address bar instead.");
		}
	};

	const layers = CATEGORIES.filter(
		(cat) =>
			!hidden.includes(cat) && shownMarkers.some((marker) => marker.cat === cat)
	);
	useMapTrail({
		layers,
		map: stage.param,
		record: recordRef && `${recordRef.kind}/${recordRef.slug}`,
	});

	const toggleItem = (group: string) => {
		if (focus === group && !offItems.includes(group)) {
			setFocus(undefined);
		}
		filters.toggleItem(group);
	};

	/** A record pulled up over the map steps down for what it shows there. */
	const showMap = () =>
		setRecordStop((stop) => (stop === "full" ? "half" : stop));

	const actions: RecordActions = {
		onGo: (target) => {
			showMap();
			go(target);
		},
		onJobs: openJobs,
		onOpen: (entry) => openRecord(entry),
		onPickGroup: (group) => {
			showMap();
			pickGroup(focus === group.id ? undefined : group.id);
		},
	};

	return {
		actions,
		atlasOpen,
		beside,
		browseKind,
		browsing,
		cardLift,
		closePanel,
		closeRecord,
		copyLink,
		desktop,
		filters,
		focus,
		found,
		go,
		hidden,
		insets,
		jobs,
		nameHint,
		offItems,
		openRecord,
		options,
		panelOpen,
		panelScroll,
		panelStop,
		pending,
		phoneSheet,
		pickGroup,
		pickItem,
		pickTab,
		pins,
		pressPin,
		previewItem,
		record,
		recordId,
		recordRef,
		recordScroll,
		recordStop,
		route,
		selected,
		selectedGroup,
		selectedId,
		setAtlasOpen,
		setCameFrom,
		setLegendSheet,
		setPanelOpen,
		setPanelStop,
		setRecordStop,
		setSelectedId,
		settings,
		setView,
		sheetScroll,
		show,
		stageRef,
		stepRecord,
		tab,
		toggleItem,
		visible: layers.length,
	};
}
