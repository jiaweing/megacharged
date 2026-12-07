"use client";

import type { VersionInfo } from "@mocodb/game-data/api";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { hasPatchHistory } from "@mocodb/game-data/site";
import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import {
	type ReactNode,
	type RefObject,
	useEffect,
	useMemo,
	useRef,
	useState,
	useTransition,
} from "react";
import { toast } from "sonner";

import { ModeToggle } from "@/components/mode-toggle";
import { BrowseIndex, BrowseKind } from "@/components/screen/browse-panel";
import {
	type RecordActions,
	RecordPanel,
	RecordTitle,
} from "@/components/screen/record-panel";
import {
	MapPicker,
	MapTools,
	OpeningMap,
	PanelAside,
	PhoneBar,
	RecordAside,
	Tabs,
	useWideScreen,
} from "@/components/screen/screen-parts";
import { ScreenSearch } from "@/components/screen/screen-search";
import { Sheet, type SheetStop } from "@/components/screen/sheet";
import { TopBar } from "@/components/screen/top-bar";
import {
	useAddressSync,
	useScreenTitle,
	useSheetFit,
} from "@/components/screen/use-screen-effects";
import { VersionList, VersionView } from "@/components/screen/versions-panel";
import type { KindGlyphs } from "@/lib/map/glyphs";
import {
	type Atlas,
	CATEGORIES,
	type LinkState,
	type Stage,
	type StageGroup,
	type StageMarker,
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
import {
	closeTarget,
	isBrowseRoute,
	isVersionRoute,
	type PanelTab,
	panelOf,
	phoneSheetOf,
	placeOf,
	type RecordRef,
} from "@/lib/screen/panel-state";
import { useEntity } from "@/lib/screen/use-entity";

import { AreaAtlas } from "./area-atlas";
import { FilterPanel } from "./filter-panel";
import { type Insets, MapStage, type StageHandle } from "./map-stage";
import { MarkerCard } from "./marker-card";
import { StoryGround } from "./story-ground";
import { StoryRoute } from "./story-route";
import { useMapFilters } from "./use-map-filters";
import { useMapSettings } from "./use-map-settings";

const WIDE = "(min-width: 64rem)";
/** Room a marker needs around it so its card is not cut off. */
const cardRoom = (): Partial<Insets> =>
	window.matchMedia(WIDE).matches
		? { bottom: 48, left: 190, right: 190, top: 520 }
		: { bottom: 380, left: 48, right: 48, top: 96 };

/** How many cards across the desktop panel shows, for its width. */
const gridOf = (wide: boolean): string =>
	wide ? "grid-cols-2! xl:grid-cols-4!" : "grid-cols-2!";

/** The height the phone sheet that is up rests at. */
const stopOf = (
	sheet: "panel" | "record" | undefined,
	panel: SheetStop,
	record: SheetStop
): SheetStop | undefined => {
	if (!sheet) {
		return;
	}
	return sheet === "record" ? record : panel;
};

/** The record the address names; the one the page was opened with shows at once. */
function useOpenRecord(route: PanelRoute, seed?: ScreenSeed) {
	const recordRef =
		route.view === "record"
			? { kind: route.kind, slug: route.slug }
			: undefined;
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

/**
 * The whole app on one screen: a full window map, a top bar with the one
 * search and the map picker, a panel with the legend and the browse lists,
 * and a record beside the map. On a phone the panel and the record are
 * bottom sheets. The path says what is open beside the map (see
 * lib/screen/panel-path.ts) and the query string what the map shows, so any
 * state can be shared and every old database address opens here.
 */
export function MapApp({
	atlas,
	counts,
	glyphs,
	initialQuery,
	latest,
	link,
	seed,
	stage,
	versions,
}: {
	atlas: Atlas;
	/** How many records each kind has, for the browse index. */
	counts: Partial<Record<EntityKind, number>>;
	/** The game's sign of each record kind. */
	glyphs: KindGlyphs;
	/** A search the address came with ("/db?q=..."). */
	initialQuery?: string;
	/** The newest game version in the data. */
	latest?: string;
	/** Map state read from the address the page was opened with. */
	link: LinkState;
	/** The record or list the address names, already fetched. */
	seed?: ScreenSeed;
	stage: Stage;
	/** Every game version mocodb has read, newest first. */
	versions: VersionInfo[];
}) {
	const router = useRouter();
	const pathname = usePathname();
	const route = useMemo(() => readPanelPath(pathname), [pathname]);
	const stageRef = useRef<StageHandle | null>(null);
	const panelScroll = useRef<HTMLDivElement>(null);
	const sheetScroll = useRef<HTMLDivElement>(null);
	const [pending, startTransition] = useTransition();
	// Before the browser has said which, both layouts are in the page and CSS
	// shows one; after that only the one in use is drawn, so a list is never
	// built twice.
	const wideScreen = useWideScreen();
	const desktop = wideScreen !== false;
	const phone = wideScreen !== true;

	const filters = useMapFilters(stage);
	const { hidden, offItems, shownMarkers } = filters;
	const options = useMapSettings(stage);
	const { found, settings } = options;
	const [focus, setFocus] = useState(() =>
		stage.groups.some((group) => group.id === link.focus)
			? link.focus
			: undefined
	);
	const [selectedId, setSelectedId] = useState(() =>
		stage.markers.some((marker) => marker.id === link.marker)
			? link.marker
			: undefined
	);
	const [view, setView] = useState<ViewState | undefined>(link.view);
	const [atlasOpen, setAtlasOpen] = useState(false);
	const [panelOpen, setPanelOpen] = useState(true);
	/** Phone: the legend sheet is up. The browse sheet follows the path. */
	const [legendSheet, setLegendSheet] = useState(false);
	const [panelStop, setPanelStop] = useState<SheetStop>("half");
	const [recordStop, setRecordStop] = useState<SheetStop>("half");
	/** The tab shown while a record is open; else the path decides. */
	const [recordTab, setRecordTab] = useState<PanelTab>("legend");
	/** The list to go back to when the open record closes. */
	const [cameFrom, setCameFrom] = useState<EntityKind | undefined>(undefined);
	const [nameHint, setNameHint] = useState<string | undefined>(undefined);
	/** The game version a record was opened from; closing it goes back there. */
	const [fromVersion, setFromVersion] = useState<string | undefined>(undefined);

	const { record, recordRef } = useOpenRecord(route, seed);
	const recordId = recordRef && `${recordRef.kind}:${recordRef.slug}`;
	const { browseKind, tab } = panelOf(route, recordTab, cameFrom);
	const browsing = tab === "browse";
	const phonePanel = legendSheet || isBrowseRoute(route);
	const phoneSheet = phoneSheetOf(phone, Boolean(recordRef), phonePanel);

	// Found markers get no pin when the reader hides them; a picked one stays.
	const pins = useMemo(
		() =>
			settings.hideFound && found.size > 0
				? shownMarkers.filter(
						(marker) => marker.id === selectedId || !found.has(marker.id)
					)
				: shownMarkers,
		[found, selectedId, settings.hideFound, shownMarkers]
	);
	const selected = shownMarkers.find((marker) => marker.id === selectedId);
	const selectedGroup = stage.groups.find((group) => group.id === selected?.g);
	const idsOf = (group: string): string[] => markersOfGroup(stage, group);

	// Open on what the link points at.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once per opened area
	useEffect(() => {
		if (link.view) {
			return;
		}
		if (selectedId) {
			stageRef.current?.reveal(selectedId, cardRoom());
		} else if (focus) {
			stageRef.current?.fit(idsOf(focus));
		}
	}, []);

	useAddressSync({
		area: stage.param,
		focus,
		home: stage.param === atlas.defaultArea,
		marker: selectedId,
		pathname,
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
		selectedId,
		sheetStop: stopOf(
			phoneSheetOf(wideScreen === false, Boolean(recordRef), phonePanel),
			panelStop,
			recordStop
		),
		stageRef,
	});

	/** Changes what is open beside the map: a new history entry, no page load. */
	const show = (next: PanelRoute) => {
		const path = panelPath(next);
		if (path !== window.location.pathname) {
			window.history.pushState(null, "", `${path}${window.location.search}`);
		}
	};

	const select = (id: string | undefined) => {
		setSelectedId(id);
		if (id) {
			setLegendSheet(false);
			requestAnimationFrame(() => stageRef.current?.reveal(id, cardRoom()));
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
			router.push(`${window.location.pathname}?${query}` as Route);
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
		setNameHint(ref.name);
		setFromVersion(route.view === "version" ? route.version : undefined);
		setCameFrom(from);
		setRecordTab(from ? "browse" : "legend");
		setRecordStop("half");
		setLegendSheet(false);
		if (!inPlace) {
			startTransition(() => {
				router.push(panelPath(target) as Route);
			});
			return;
		}
		show(target);
		if (group) {
			pickGroup(group.id);
		}
	};

	const closeRecord = () => {
		// The map goes back to everything when the record that narrowed it closes.
		const key = record.entity?.key;
		if (recordRef && key && focus === `${recordRef.kind}:${key}`) {
			setFocus(undefined);
		}
		show(closeTarget({ browseKind, fromVersion, recordTab }));
	};

	const pickTab = (next: PanelTab) => {
		if (route.view === "record") {
			setRecordTab(next);
			return;
		}
		if (next === "browse") {
			setPanelStop("full");
			show({ view: "browse" });
		} else {
			show({ view: "map" });
			setLegendSheet(true);
		}
	};

	const copyLink = async () => {
		try {
			await navigator.clipboard.writeText(window.location.href);
			toast.success("Link copied. It opens this exact view.");
		} catch {
			toast.error("Could not copy. Copy the address bar instead.");
		}
	};

	const visible = CATEGORIES.filter(
		(cat) =>
			!hidden.includes(cat) && shownMarkers.some((marker) => marker.cat === cat)
	).length;

	const toggleItem = (group: string) => {
		if (focus === group && !offItems.includes(group)) {
			setFocus(undefined);
		}
		filters.toggleItem(group);
	};

	const actions: RecordActions = {
		onGo: go,
		onOpen: (entry) => openRecord(entry),
		onPickGroup: (group) =>
			pickGroup(focus === group.id ? undefined : group.id),
	};

	/** `compact`: the phone sheet, where every category starts folded. */
	const legend = (compact = false) => (
		<div className="flex flex-col gap-3">
			{stage.places?.length ? (
				<StoryRoute onOpen={(area) => go({ area })} places={stage.places} />
			) : null}
			<FilterPanel
				anyFilters={filters.anyFilters}
				compact={compact}
				focus={focus}
				hidden={hidden}
				offItems={offItems}
				onFocus={pickGroup}
				onSetAll={filters.setAll}
				onToggle={filters.toggleCategory}
				onToggleItem={toggleItem}
				stage={stage}
				stateOf={filters.stateOf}
			/>
			<button
				className="self-start rounded-md px-1 font-bold font-label text-heading-accent text-xs outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
				onClick={() =>
					openRecord({
						kind: stage.entry.kind,
						name: stage.name,
						slug: stage.entry.slug,
					})
				}
				type="button"
			>
				About {stage.name}
			</button>
		</div>
	);

	const versionsBody = (): ReactNode =>
		route.view === "version" ? (
			<VersionView
				glyphs={glyphs}
				key={route.version}
				latest={latest}
				onBack={() => show({ view: "versions" })}
				onOpenKind={(kind) => show({ kind, view: "kind" })}
				onOpenRecord={(change) =>
					openRecord({
						key: change.key,
						kind: change.kind,
						name: change.name,
						slug: change.slug,
					})
				}
				onOpenVersion={(version) => show({ version, view: "version" })}
				seed={seed?.diff?.gameVersion === route.version ? seed.diff : undefined}
				version={route.version}
				versions={versions}
			/>
		) : (
			<VersionList
				latest={latest}
				onBack={() => show({ view: "browse" })}
				onOpenVersion={(version) => show({ version, view: "version" })}
				versions={versions}
			/>
		);

	const browse = (
		gridClassName: string,
		scrollRoot: RefObject<HTMLDivElement | null>
	): ReactNode => {
		if (isVersionRoute(route)) {
			return versionsBody();
		}
		return browseKind ? (
			<BrowseKind
				glyphs={glyphs}
				gridClassName={gridClassName}
				key={browseKind}
				kind={browseKind}
				onBack={() => {
					setCameFrom(undefined);
					show({ view: "browse" });
				}}
				onOpenRecord={(item) =>
					openRecord(
						{
							key: item.key,
							kind: item.kind,
							name: item.name,
							slug: item.slug,
						},
						browseKind
					)
				}
				scrollRoot={scrollRoot}
				seed={seed?.list?.kind === browseKind ? seed.list.items : undefined}
				selectedId={recordId}
			/>
		) : (
			<BrowseIndex
				counts={counts}
				glyphs={glyphs}
				latest={latest}
				onOpenKind={(kind) => show({ kind, view: "kind" })}
				onOpenVersions={() => show({ view: "versions" })}
				versionCount={versions.length}
			/>
		);
	};

	/** What a marker is, as its card names it. */
	const kindOf = (marker: StageMarker): string =>
		marker.p === undefined
			? stage.legend[marker.cat]
			: `${stage.legend[marker.cat]} in ${stage.places?.[marker.p]?.name ?? stage.name}`;

	const card = (className?: string) =>
		selected ? (
			<MarkerCard
				className={className}
				facts={stage.facts[selected.f] ?? []}
				focused={focus === selected.g}
				found={found.has(selected.id)}
				group={selectedGroup}
				kindLabel={kindOf(selected)}
				marker={selected}
				onClose={() => setSelectedId(undefined)}
				onCopy={copyLink}
				onFocus={() => pickGroup(focus === selected.g ? undefined : selected.g)}
				// An area is not a spot to tick off.
				onFound={
					selected.z === undefined
						? () => options.toggleFound(selected)
						: undefined
				}
				onOpenEntry={(group: StageGroup) => {
					if (group.entry) {
						const [, key] = group.id.split(":");
						// The record takes the card's place; the map shows the whole group.
						setSelectedId(undefined);
						openRecord({
							key,
							kind: group.entry.kind,
							name: group.name,
							slug: group.entry.slug,
						});
					}
				}}
			/>
		) : null;

	const recordLabel = record.entity?.name ?? nameHint ?? "Record";
	const recordBody = (kind: EntityKind, showHeader: boolean) => (
		<RecordPanel
			actions={actions}
			entity={record.entity}
			fallbackName={nameHint}
			history={hasPatchHistory(versions)}
			kind={kind}
			onRetry={() => window.location.reload()}
			showHeader={showHeader}
			stage={stage}
			status={record.status}
		/>
	);

	/** Phone: legend and browse in one sheet. */
	const panelSheet = () => (
		<Sheet
			bodyRef={sheetScroll}
			className="lg:hidden"
			label="Legend and browse"
			onClose={() => {
				setLegendSheet(false);
				if (route.view !== "map") {
					show({ view: "map" });
				}
			}}
			onStop={setPanelStop}
			stop={panelStop}
			stops={["half", "full"]}
			title={<Tabs onPick={pickTab} tab={tab} />}
		>
			{browsing ? (
				browse("grid-cols-3!", sheetScroll)
			) : (
				<div className="flex flex-col gap-4">
					{legend(true)}
					<div className="flex items-center justify-between gap-3 rounded-xl bg-muted px-3 py-1.5">
						<span className="font-label font-semibold text-foreground text-sm">
							Light or dark
						</span>
						<span className="rounded-lg bg-moco-night">
							<ModeToggle />
						</span>
					</div>
				</div>
			)}
		</Sheet>
	);

	/** Phone: the open record as a sheet with three sizes. */
	const recordSheet = (kind: EntityKind) => (
		<Sheet
			className="lg:hidden"
			label={recordLabel}
			onClose={closeRecord}
			onStop={setRecordStop}
			stop={recordStop}
			stops={["peek", "half", "full"]}
			title={
				<RecordTitle
					compact
					kind={kind}
					name={record.entity?.name ?? nameHint}
					variant={record.entity?.variant}
				/>
			}
		>
			{recordBody(kind, false)}
		</Sheet>
	);

	// The list gets the wide panel only while no record is open beside it.
	const widePanel = browsing && Boolean(browseKind) && !recordRef;

	return (
		<div className="flex h-svh min-h-[30rem] w-full flex-col" data-screen="">
			<TopBar>
				<ScreenSearch
					className="max-md:order-2 md:w-[26rem] md:flex-none"
					initialQuery={initialQuery}
					onOpenRecord={(result) =>
						openRecord({
							key: result.key,
							kind: result.kind,
							name: result.name,
							slug: result.slug,
						})
					}
					onPickGroup={(group) => pickGroup(group.id)}
					stage={stage}
				/>
				<MapPicker name={stage.name} onOpen={() => setAtlasOpen(true)} />
			</TopBar>

			<div className="relative flex min-h-0 flex-1 overflow-hidden bg-background">
				<PanelAside
					gameVersion={atlas.gameVersion}
					onPickTab={pickTab}
					onSetOpen={setPanelOpen}
					open={panelOpen}
					scrollRef={panelScroll}
					showBody={desktop}
					tab={tab}
					wide={widePanel}
				>
					{browsing ? browse(gridOf(widePanel), panelScroll) : legend()}
				</PanelAside>

				<div className="relative min-w-0 flex-1">
					<MapStage
						className="absolute inset-0"
						focus={focus}
						found={found}
						ground={stage.ground}
						grouped={settings.grouped}
						groups={stage.groups}
						height={stage.height}
						hidden={hidden}
						initialView={link.view}
						insets={insets}
						kindOf={kindOf}
						label={stage.name}
						markers={pins}
						names={settings.names}
						onOpenPlace={(area) => go({ area })}
						onSelect={select}
						onViewChange={setView}
						places={stage.places}
						popup={card()}
						popupClassName="max-lg:hidden"
						ref={stageRef}
						selectedId={selectedId}
						width={stage.width}
						zones={stage.zones}
					>
						{stage.places ? (
							<StoryGround places={stage.places} routes={stage.routes ?? []} />
						) : null}
					</MapStage>

					<MapTools
						onCopy={copyLink}
						onFit={() => stageRef.current?.fit()}
						onZoom={(factor) => stageRef.current?.zoomBy(factor)}
						options={options}
					/>

					<PhoneBar
						card={card("w-full")}
						onBrowse={() => pickTab("browse")}
						onLegend={() => {
							setPanelStop("half");
							setLegendSheet(true);
						}}
						visible={visible}
					/>

					{phoneSheet === "panel" ? panelSheet() : null}
					{phoneSheet === "record" && recordRef
						? recordSheet(recordRef.kind)
						: null}

					{atlasOpen ? (
						<AreaAtlas
							atlas={atlas}
							current={stage.param}
							onClose={() => setAtlasOpen(false)}
							onPick={(slug) => go({ area: slug })}
						/>
					) : null}

					{pending ? <OpeningMap /> : null}
				</div>

				{desktop && recordRef ? (
					<RecordAside label={recordLabel} onClose={closeRecord}>
						{recordBody(recordRef.kind, true)}
					</RecordAside>
				) : null}
			</div>
		</div>
	);
}
