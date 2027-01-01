"use client";

import type { VersionInfo } from "@mocodb/game-data/api";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { hasPatchHistory } from "@mocodb/game-data/site";
import { type ReactNode, type RefObject, useState } from "react";

import { BrowseIndex, BrowseKind } from "@/components/screen/browse-panel";
import { RecordTitle } from "@/components/screen/record-title";
import {
	MapPicker,
	MapTools,
	OpeningMap,
	PanelAside,
	PhoneBar,
	RecordAside,
	RecordSteps,
	Tabs,
	tabBeside,
} from "@/components/screen/screen-parts";
import { ScreenSearch } from "@/components/screen/screen-search";
import { Sheet } from "@/components/screen/sheet";
import { TopBar } from "@/components/screen/top-bar";
import { splitQuiet } from "@/lib/game/patches";
import type { KindGlyphs } from "@/lib/map/glyphs";
import {
	type Atlas,
	addressLink,
	type LinkState,
	type Stage,
	type StageGroup,
	type StageMarker,
} from "@/lib/map/model";
import type { KindFaces } from "@/lib/screen/faces";
import type { ScreenSeed } from "@/lib/screen/load";
import { isVersionRoute } from "@/lib/screen/panel-state";

import { AreaAtlas } from "./area-atlas";
import { FilterPanel } from "./filter-panel";
import { GroundPriority } from "./ground-picture";
import { MapStage } from "./map-stage";
import { MarkerCard } from "./marker-card";
import {
	DailyJobs,
	RecordPanel,
	usePanelParts,
	VersionList,
	VersionView,
} from "./panel-parts";
import { StoryGround } from "./story-ground";
import { useMapScreen } from "./use-map-screen";
import { useStageMarkers } from "./use-stage-markers";

/** How many cards across the desktop panel shows, for its width. */
const gridOf = (wide: boolean): string =>
	wide ? "grid-cols-2! xl:grid-cols-4!" : "grid-cols-2!";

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
	faces,
	glyphs,
	initialQuery,
	latest,
	link: served,
	phoneAsks,
	seed,
	stage: seedStage,
	versions,
}: {
	atlas: Atlas;
	/** How many records each kind has, for the browse index. */
	counts: Partial<Record<EntityKind, number>>;
	/** A few pictures of each kind, for the browse index. */
	faces: KindFaces;
	/** The game's sign of each record kind. */
	glyphs: KindGlyphs;
	/** A search the address came with ("/db?q=..."). */
	initialQuery?: string;
	/** The newest game version in the data. */
	latest?: string;
	/** Map state read from the address the page was opened with. */
	link: LinkState;
	/** The browser that asked for the page says it is a phone (lib/phone-agent.ts). */
	phoneAsks: boolean;
	/** The record or list the address names, already fetched. */
	seed?: ScreenSeed;
	/** The map, with only its first view's markers; the rest load here. */
	stage: Stage;
	/** Every game version Megacharged has read, newest first. */
	versions: VersionInfo[];
}) {
	const stage = useStageMarkers(seedStage);
	usePanelParts();
	// Back from another page renders the map as it was first served, while the
	// address bar still holds the pin and view the reader had. On the server,
	// and on a first load, both say the same.
	const [link] = useState(() =>
		typeof window === "undefined"
			? served
			: addressLink(served, window.location.search, seedStage.param)
	);
	const {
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
		setView,
		settings,
		sheetScroll,
		show,
		stageRef,
		stepRecord,
		tab,
		toggleItem,
		visible,
	} = useMapScreen({ atlas, link, phoneAsks, seed, stage });

	/** `compact`: the phone sheet, where every category starts folded. */
	const legend = (compact = false) => (
		<div className="flex flex-col gap-3">
			<FilterPanel
				anyFilters={filters.anyFilters}
				compact={compact}
				everySpawn={
					stage.campaign
						? {
								on: !settings.grouped,
								onToggle: () => options.set("grouped", !settings.grouped),
							}
						: undefined
				}
				focus={focus}
				hidden={hidden}
				jobsOnMap={
					jobs.markers
						? {
								count: jobs.marks.shown.filter((id) =>
									jobs.places.some((place) => id.startsWith(`${place.slug}|`))
								).length,
								onShowAll: jobs.clearMap,
							}
						: undefined
				}
				offItems={offItems}
				onFocus={pickItem}
				onPreviewItem={previewItem}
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

	/** The Jobs tab: this map's daily jobs as a checklist that picks the pins. */
	const jobsPanel = () => (
		<DailyJobs
			jobs={jobs}
			onGo={(area) => go({ area })}
			onOpenPlace={(place) =>
				openRecord({
					key: place.key,
					kind: "area",
					name: place.name,
					slug: place.slug,
				})
			}
			stage={stage}
		/>
	);

	/** What the panel shows for the tab that is open. */
	const panelBody = (
		compact: boolean,
		gridClassName: string,
		scrollRoot: RefObject<HTMLDivElement | null>
	): ReactNode => {
		if (browsing) {
			return browse(gridClassName, scrollRoot);
		}
		return tab === "jobs" ? jobsPanel() : legend(compact);
	};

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
				count={counts[browseKind]}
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
				paused={pending}
				scrollRoot={scrollRoot}
				seed={seed?.list?.kind === browseKind ? seed.list : undefined}
				selectedId={recordId}
			/>
		) : (
			<BrowseIndex
				counts={counts}
				faces={faces}
				glyphs={glyphs}
				latest={latest}
				onOpenKind={(kind) => show({ kind, view: "kind" })}
				onOpenVersions={() => show({ view: "versions" })}
				versionCount={splitQuiet(versions).changed.length}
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
			campaigns={atlas.campaigns}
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
			label="Legend, jobs and browse"
			onClose={closePanel}
			onStop={setPanelStop}
			onSwipe={(step) => {
				const next = tabBeside(tab, step);
				if (next) {
					pickTab(next);
				}
			}}
			stop={panelStop}
			title={<Tabs onPick={pickTab} tab={tab} />}
		>
			{browsing || tab === "jobs"
				? panelBody(true, "grid-cols-3!", sheetScroll)
				: legend(true)}
		</Sheet>
	);

	/** Phone: the open record as a sheet, with the records beside it in its list. */
	const recordSheet = (kind: EntityKind) => (
		<Sheet
			actions={<RecordSteps beside={beside} onStep={stepRecord} />}
			bodyRef={recordScroll}
			className="lg:hidden"
			label={recordLabel}
			onClose={closeRecord}
			onStop={setRecordStop}
			onSwipe={stepRecord}
			stop={recordStop}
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
		// The map fills the whole screen; the top bar, the panels and the tools
		// float over it as islands, and its fits keep clear of them.
		<div
			className="relative h-svh min-h-[30rem] w-full overflow-hidden bg-background"
			data-screen=""
		>
			<GroundPriority value={seed ? "low" : undefined}>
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
					onSelect={pressPin}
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
			</GroundPriority>

			<TopBar floating>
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
				<MapPicker
					name={stage.name}
					onOpenChange={setAtlasOpen}
					open={atlasOpen}
				>
					<AreaAtlas
						atlas={atlas}
						current={stage.param}
						onClose={() => setAtlasOpen(false)}
						onPick={(slug) => go({ area: slug })}
					/>
				</MapPicker>
			</TopBar>

			{/* Under the top bar: the panel, the room for the tools and the record. */}
			<div className="pointer-events-none absolute inset-x-0 top-14 bottom-0 flex lg:top-15">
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
					{panelBody(false, gridOf(widePanel), panelScroll)}
				</PanelAside>

				<div className="relative min-w-0 flex-1">
					<MapTools
						onCopy={copyLink}
						onFit={() => stageRef.current?.fit()}
						onZoom={(factor) => stageRef.current?.zoomBy(factor)}
						options={options}
					/>

					<PhoneBar
						card={card("w-full")}
						lift={cardLift}
						onBrowse={() => {
							setPanelStop("half");
							pickTab("browse");
						}}
						onJobs={() => {
							setPanelStop("half");
							pickTab("jobs");
							setLegendSheet(true);
						}}
						onLegend={() => {
							setPanelStop("half");
							pickTab("legend");
							setLegendSheet(true);
						}}
						visible={visible}
					/>

					{phoneSheet === "panel" ? panelSheet() : null}
					{phoneSheet === "record" && recordRef
						? recordSheet(recordRef.kind)
						: null}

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
