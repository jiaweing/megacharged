"use client";

import { Button } from "@mocodb/ui/components/button";
import { cn } from "@mocodb/ui/lib/utils";
import {
	ArrowRightIcon,
	LinkIcon,
	MinusIcon,
	PanelLeftCloseIcon,
	PanelLeftOpenIcon,
	PlusIcon,
	ScanIcon,
	SearchIcon,
	SlidersHorizontalIcon,
	XIcon,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { entityHref } from "@/lib/kind-style";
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

import { AreaAtlas } from "./area-atlas";
import { AreaButton } from "./area-button";
import { FilterPanel } from "./filter-panel";
import { MapSearch } from "./map-search";
import { type Insets, MapStage, type StageHandle } from "./map-stage";
import { MarkerCard } from "./marker-card";
import { StoryGround } from "./story-ground";
import { useMapFilters } from "./use-map-filters";
import { useMapSettings } from "./use-map-settings";

const ZOOM_STEP = 1.6;
const WIDE = "(min-width: 64rem)";
/** Room a marker needs around it so its card is not cut off. */
const cardRoom = (): Partial<Insets> =>
	window.matchMedia(WIDE).matches
		? { bottom: 48, left: 190, right: 190, top: 450 }
		: { bottom: 380, left: 48, right: 48, top: 96 };

/**
 * The map-first home: a full screen map of one area, a side panel to pick the
 * area and filter what is on it, and a card for the picked marker. What is on
 * screen is kept in the address bar, so any view can be shared.
 */
export function MapApp({
	atlas,
	link,
	stage,
}: {
	atlas: Atlas;
	/** Map state read from the address the page was opened with. */
	link: LinkState;
	stage: Stage;
}) {
	const router = useRouter();
	const stageRef = useRef<StageHandle | null>(null);
	const searchRef = useRef<HTMLInputElement | null>(null);
	const [pending, startTransition] = useTransition();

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
	const [sheet, setSheet] = useState<"closed" | "filters" | "search">("closed");
	const [panelOpen, setPanelOpen] = useState(true);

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
	const selectedGroup = selected
		? stage.groups.find((group) => group.id === selected.g)
		: undefined;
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

	// Keep the address in step with the screen, without a page load.
	useEffect(() => {
		const untouched =
			stage.param === atlas.defaultArea && !(focus || selectedId || view);
		const query = untouched
			? ""
			: writeLink({
					area: stage.param,
					focus,
					marker: selectedId,
					// Filters and settings are the reader's own, kept in the browser for every map.
					off: [],
					view,
				});
		const url = query ? `/?${query}` : "/";
		if (url !== `${window.location.pathname}${window.location.search}`) {
			window.history.replaceState(null, "", url);
		}
	}, [atlas.defaultArea, stage.param, focus, selectedId, view]);

	const select = (id: string | undefined) => {
		setSelectedId(id);
		if (id) {
			setSheet("closed");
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
		setSheet("closed");
		const ids = idsOf(group);
		if (ids.length === 1 && ids[0]) {
			select(ids[0]);
			return;
		}
		requestAnimationFrame(() => stageRef.current?.fit(ids));
	};

	const go = (target: { area: string; focus?: string }) => {
		setAtlasOpen(false);
		setSheet("closed");
		if (target.area === stage.param) {
			pickGroup(target.focus);
			return;
		}
		const query = writeLink({
			area: target.area,
			focus: target.focus,
			off: [],
		});
		startTransition(() => {
			router.push(`/?${query}` as Route);
		});
	};

	const copyLink = async () => {
		try {
			await navigator.clipboard.writeText(window.location.href);
			toast.success("Link copied. It opens this exact view.");
		} catch {
			toast.error("Could not copy. Copy the address bar instead.");
		}
	};

	const openSearch = () => {
		setSheet("search");
		requestAnimationFrame(() => searchRef.current?.focus());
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

	/** `compact`: the phone sheet, where every category starts folded. */
	const body = (ref?: typeof searchRef, compact = false) => (
		<MapSearch
			inputRef={ref}
			onGo={go}
			onPickGroup={(group: StageGroup) => pickGroup(group.id)}
			stage={stage}
		>
			<FilterPanel
				anyFilters={filters.anyFilters}
				compact={compact}
				focus={focus}
				foundCount={options.foundEverywhere}
				hidden={hidden}
				offItems={offItems}
				onClearFound={options.clearFound}
				onFocus={pickGroup}
				onSetAll={filters.setAll}
				onSetting={options.set}
				onToggle={filters.toggleCategory}
				onToggleItem={toggleItem}
				settings={settings}
				stage={stage}
				stateOf={filters.stateOf}
			/>
		</MapSearch>
	);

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
				kindLabel={
					selected.p === undefined
						? stage.legend[selected.cat]
						: `${stage.legend[selected.cat]} in ${stage.places?.[selected.p]?.name ?? stage.name}`
				}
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
			/>
		) : null;

	return (
		<div className="relative flex h-[calc(100svh-var(--moco-header))] min-h-[30rem] w-full overflow-hidden bg-background">
			<aside
				aria-label="Map panel"
				className={cn(
					"scroll-lane z-10 hidden w-[22.5rem] shrink-0 flex-col gap-3 overflow-y-auto bg-card py-4 pl-4 shadow-[6px_0_0_var(--surface-lip)]",
					panelOpen && "lg:flex"
				)}
			>
				<AreaButton onClick={() => setAtlasOpen(true)} stage={stage} />
				{body()}
				<div className="mt-auto flex flex-col gap-3 px-1 pt-4">
					<Link
						className="inline-flex items-center gap-1.5 self-start font-black font-heading text-heading-accent text-xs uppercase tracking-wide outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
						href={entityHref(stage.entry.kind, stage.entry.slug)}
					>
						About {stage.name}
						<ArrowRightIcon aria-hidden="true" className="size-3.5 stroke-3" />
					</Link>
					<p className="font-medium text-muted-foreground text-xs/relaxed">
						Spawn spots and timers are the values in the game&apos;s released
						data{atlas.gameVersion ? `, version ${atlas.gameVersion}` : ""}.
						Live events can differ.
					</p>
				</div>
			</aside>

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

				{/* Phone: the area and the search sit on top of the map. */}
				<div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-start gap-2 *:pointer-events-auto lg:hidden">
					<AreaButton
						className="flex-1"
						compact
						onClick={() => setAtlasOpen(true)}
						stage={stage}
					/>
					<Button
						aria-label="Search the map"
						className="size-12 rounded-2xl"
						onClick={openSearch}
						size="icon-lg"
						variant="outline"
					>
						<SearchIcon />
					</Button>
				</div>

				<Button
					aria-expanded={panelOpen}
					aria-label={panelOpen ? "Hide the panel" : "Show the panel"}
					className="absolute top-4 left-5 z-10 max-lg:hidden"
					onClick={() => setPanelOpen(!panelOpen)}
					size="icon"
					title={panelOpen ? "Hide the panel" : "Show the panel"}
					variant="outline"
				>
					{panelOpen ? <PanelLeftCloseIcon /> : <PanelLeftOpenIcon />}
				</Button>

				<div className="absolute top-[4.75rem] right-3 z-10 flex flex-col gap-2.5 lg:top-4 lg:right-4">
					<Button
						aria-label="Zoom in"
						onClick={() => stageRef.current?.zoomBy(ZOOM_STEP)}
						size="icon"
						title="Zoom in"
						variant="outline"
					>
						<PlusIcon />
					</Button>
					<Button
						aria-label="Zoom out"
						onClick={() => stageRef.current?.zoomBy(1 / ZOOM_STEP)}
						size="icon"
						title="Zoom out"
						variant="outline"
					>
						<MinusIcon />
					</Button>
					<Button
						aria-label="Fit the whole map"
						onClick={() => stageRef.current?.fit()}
						size="icon"
						title="Fit the whole map"
						variant="outline"
					>
						<ScanIcon />
					</Button>
					<Button
						aria-label="Copy a link to this view"
						onClick={copyLink}
						size="icon"
						title="Copy a link to this view"
						variant="outline"
					>
						<LinkIcon />
					</Button>
				</div>

				{/* Phone: filters open from the bottom; a picked marker's card takes their place. */}
				<div
					className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex items-end justify-between gap-3 *:pointer-events-auto"
					// The whole-area fit keeps the map clear of this row (FIT_CLEAR in ./stage-fit.ts).
					data-map-fit-clear=""
				>
					{selected ? (
						<div className="w-full lg:hidden">{card("w-full")}</div>
					) : (
						<Button
							className="lg:hidden"
							onClick={() => setSheet("filters")}
							size="lg"
						>
							<SlidersHorizontalIcon data-icon="inline-start" />
							Filters
							<span className="opacity-75">{visible}</span>
						</Button>
					)}
					<p
						className={cn(
							"ml-auto min-w-0 max-w-[14.5rem] rounded-lg bg-moco-night/85 px-2.5 py-1.5 text-right font-semibold text-[0.62rem] text-white/90 leading-snug lg:max-w-[27rem] lg:text-[0.7rem]",
							selected && "max-lg:hidden"
						)}
					>
						This material is unofficial and is not endorsed by Supercell. For
						more information see Supercell&apos;s Fan Content Policy:{" "}
						<a
							className="font-bold text-moco-cyan underline underline-offset-2 [overflow-wrap:anywhere] hover:text-white lg:whitespace-nowrap"
							href="https://www.supercell.com/fan-content-policy"
							rel="noreferrer"
							target="_blank"
						>
							www.supercell.com/fan-content-policy
						</a>
					</p>
				</div>

				{sheet === "closed" ? null : (
					<div className="absolute inset-0 z-20 flex flex-col justify-end lg:hidden">
						<button
							aria-label="Close the filters"
							className="min-h-16 flex-1 bg-moco-night/50"
							onClick={() => setSheet("closed")}
							type="button"
						/>
						<div
							aria-label="Search and filters"
							className="flex max-h-[80%] flex-col gap-3 overflow-y-auto rounded-t-3xl bg-card p-3 pb-6"
							role="dialog"
						>
							<div className="flex items-center justify-between gap-3 pl-1">
								<h2 className="text-xl">
									{sheet === "search" ? "Search" : "Filters"}
								</h2>
								<button
									aria-label="Close"
									className="flex size-9 items-center justify-center rounded-xl bg-muted text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
									onClick={() => setSheet("closed")}
									type="button"
								>
									<XIcon className="size-4 stroke-3" />
								</button>
							</div>
							{body(searchRef, true)}
						</div>
					</div>
				)}

				{atlasOpen ? (
					<AreaAtlas
						atlas={atlas}
						current={stage.param}
						onClose={() => setAtlasOpen(false)}
						onPick={(slug) => go({ area: slug })}
					/>
				) : null}

				{pending ? (
					<div
						aria-live="polite"
						className="absolute inset-0 z-40 flex items-center justify-center bg-background/75"
					>
						<p className="moco-display rounded-2xl bg-moco-orange px-5 py-3 text-2xl text-white shadow-[0_3px_0_var(--cta-lip)]">
							Opening the map
						</p>
					</div>
				) : null}
			</div>
		</div>
	);
}
