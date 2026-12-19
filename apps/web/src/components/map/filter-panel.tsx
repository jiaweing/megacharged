"use client";

import { cn } from "@mocodb/ui/lib/utils";
import {
	ChevronDownIcon,
	ChevronRightIcon,
	EyeIcon,
	EyeOffIcon,
	ListChecksIcon,
	XIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PANEL_TITLE } from "@/components/screen/panel-styles";
import { entityHref } from "@/lib/kind-style";
import type { MapSettings } from "@/lib/map/found";
import { legendRows } from "@/lib/map/legend";
import {
	CATEGORIES,
	type Category,
	type Stage,
	type StageGroup,
} from "@/lib/map/model";

import { CATEGORY_STYLE } from "./category-style";
import { CategoryToggle, GroupRow, SettingSwitch } from "./filter-rows";
import { GroupBadge } from "./group-badge";
import type { Shown } from "./use-map-filters";

const ALL_BUTTON =
	"flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg font-black font-heading text-xs uppercase tracking-wide outline-none transition-[translate,opacity] focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-px disabled:pointer-events-none disabled:opacity-45 motion-reduce:transition-none";

/**
 * The settings that are not about one thing: one choice for every marker type
 * on every map, kept in the browser.
 */
function EveryMap({
	foundCount,
	onClearFound,
	onSetting,
	settings,
}: {
	foundCount: number;
	onClearFound?: () => void;
	onSetting: (key: keyof MapSettings, on: boolean) => void;
	settings: MapSettings;
}) {
	let foundHint = "Tick a pin off on its card";
	if (foundCount > 0) {
		foundHint = settings.hideFound
			? `${foundCount} found, not shown`
			: `${foundCount} found, shown with a tick`;
	}
	return (
		<section
			aria-label="Settings for every map"
			className="rounded-xl bg-muted p-1"
		>
			<h3 className="flex items-baseline justify-between gap-2 px-3 pt-1.5 pb-1 font-black font-heading text-[0.65rem] text-muted-foreground uppercase tracking-wider">
				All pins, every map
				{foundCount > 0 && onClearFound ? (
					<button
						className="rounded-sm font-black font-heading text-[0.65rem] text-heading-accent uppercase tracking-wider outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
						onClick={onClearFound}
						title="Forget every found mark, on every map"
						type="button"
					>
						Clear found
					</button>
				) : null}
			</h3>
			<SettingSwitch
				hint={
					settings.grouped
						? "Close pins share a count"
						: "Only pins on one spot share"
				}
				label="Group nearby"
				on={settings.grouped}
				onToggle={() => onSetting("grouped", !settings.grouped)}
			/>
			<SettingSwitch
				hint={
					settings.names
						? "By each pin with room for it"
						: "Only on the pin you pick"
				}
				label="Pin names"
				on={settings.names}
				onToggle={() => onSetting("names", !settings.names)}
			/>
			<SettingSwitch
				hint={foundHint}
				label="Hide found"
				on={settings.hideFound}
				onToggle={() => onSetting("hideFound", !settings.hideFound)}
			/>
		</section>
	);
}

/**
 * What the game data names for this place without a spot on the map. No pins,
 * so the rows only lead to the entry.
 */
function Unplaced({ groups }: { groups: StageGroup[] }) {
	return (
		<section
			aria-label="No fixed spot on this map"
			className="mt-1 rounded-2xl bg-muted/60 p-1.5"
		>
			<h3 className="px-2 pt-1.5 font-black font-heading text-heading text-xs uppercase tracking-wide">
				No fixed spot on this map
			</h3>
			<p className="px-2 pt-0.5 pb-1.5 font-medium text-[0.7rem] text-muted-foreground leading-snug">
				The game data lists these for this place without a position, so they
				have no pin.
				{groups.some((group) => group.random)
					? " Random ones are map events the game rolls now and then."
					: null}
			</p>
			<ul className="flex flex-col gap-0.5">
				{groups.map((group) => {
					const row = (
						<>
							<GroupBadge
								cat={group.cat}
								className="size-7"
								glyph={group.glyph}
								iconUrl={group.iconUrl}
								sizes="28px"
								still={group.still}
								type={group.type}
							/>
							<span className="min-w-0 flex-1 truncate font-bold text-sm">
								{group.name}
							</span>
							{group.random ? (
								<span className="shrink-0 rounded-md bg-moco-orange px-1.5 py-0.5 font-black font-heading text-[0.6rem] text-white uppercase tracking-wider">
									Random
								</span>
							) : null}
							<span className="font-semibold text-muted-foreground text-xs">
								{CATEGORY_STYLE[group.cat].plural}
							</span>
						</>
					);
					return (
						<li key={group.id}>
							{group.entry ? (
								<Link
									className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-foreground outline-none hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/60"
									href={entityHref(group.entry.kind, group.entry.slug)}
								>
									{row}
									{/* A chevron, not the off-site arrow: the entry is our own page, opened in this tab. */}
									<ChevronRightIcon
										aria-hidden="true"
										className="size-3.5 shrink-0 stroke-3 text-muted-foreground"
									/>
								</Link>
							) : (
								<span className="flex items-center gap-2.5 px-2 py-1.5 text-foreground">
									{row}
								</span>
							)}
						</li>
					);
				})}
			</ul>
		</section>
	);
}

/**
 * Side panel list: one row per marker category with a switch, and under it the
 * things in that category. Picking one shows only its markers.
 */
export function FilterPanel({
	anyFilters = false,
	compact = false,
	everySpawn,
	focus,
	foundCount = 0,
	hidden,
	jobsOnMap,
	offItems = [],
	onClearFound,
	onFocus,
	onPreviewItem,
	onSetAll,
	onSetting,
	onToggle,
	onToggleItem,
	settings,
	stage,
	stateOf,
}: {
	/** Anything is switched off, on this map or another: Show all has work to do. */
	anyFilters?: boolean;
	/** The phone sheet: every category starts folded. */
	compact?: boolean;
	/**
	 * Campaign maps: the legend's own switch for every spawn at once, one pin
	 * each. It is the map settings' "Group nearby" turned the other way, so
	 * both always agree and it counts on every map.
	 */
	everySpawn?: { on: boolean; onToggle: () => void };
	focus?: string;
	/** Found marks on every map together. */
	foundCount?: number;
	hidden: readonly Category[];
	/** Daily jobs choose the pins: how many jobs, and the way back to the legend's pins. */
	jobsOnMap?: { count: number; onShowAll: () => void };
	/** Things switched off one by one inside a category that is on. */
	offItems?: readonly string[];
	onClearFound?: () => void;
	onFocus: (group: string | undefined) => void;
	/** The pointer or focus came to a thing's row: its record can start loading. */
	onPreviewItem?: (group: StageGroup) => void;
	/** Everything on, or everything off, on every map. */
	onSetAll: (on: boolean) => void;
	/** Changes one setting for every map. Without it, the settings are not shown. */
	onSetting?: (key: keyof MapSettings, on: boolean) => void;
	onToggle: (cat: Category) => void;
	onToggleItem: (group: string) => void;
	settings?: MapSettings;
	stage: Stage;
	stateOf: (cat: Category) => Shown;
}) {
	const [open, setOpen] = useState<readonly Category[]>(() => {
		const focused = stage.groups.find((group) => group.id === focus);
		if (focused) {
			return [focused.cat];
		}
		// A category with things switched off opens, so the reader sees which.
		const some = CATEGORIES.filter((cat) => stateOf(cat) === "some");
		if (compact || some.length > 0) {
			return some;
		}
		return ["boss", "campaignBoss"];
	});
	// Saved filters are read after the first paint, so open the categories
	// with things switched off once they arrive.
	const someKey = CATEGORIES.filter((cat) => stateOf(cat) === "some").join(",");
	const openedSome = useRef<boolean>(false);
	useEffect(() => {
		if (openedSome.current || !someKey) {
			return;
		}
		openedSome.current = true;
		const some = someKey.split(",") as Category[];
		setOpen((prev) => [...prev, ...some.filter((cat) => !prev.includes(cat))]);
	}, [someKey]);

	const unplaced = stage.unplaced.filter(
		(group) => !(hidden.includes(group.cat) || offItems.includes(group.id))
	);

	const rows = legendRows(stage);

	const focused = stage.groups.find((group) => group.id === focus);

	if (rows.length === 0) {
		return (
			<div className="flex flex-col gap-2">
				<p className="rounded-2xl bg-muted p-4 font-semibold text-muted-foreground text-sm">
					The game data places no spawns or landmarks on this map.
				</p>
				{unplaced.length > 0 ? <Unplaced groups={unplaced} /> : null}
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-2">
			<h2 className={PANEL_TITLE}>On this map</h2>
			<div className="flex items-center gap-2">
				<button
					className={cn(
						ALL_BUTTON,
						"bg-moco-row text-white shadow-[0_3px_0_var(--moco-panel)] hover:brightness-110"
					)}
					disabled={!anyFilters}
					onClick={() => onSetAll(true)}
					title="Turn everything on, on every map"
					type="button"
				>
					<EyeIcon aria-hidden="true" className="size-4 stroke-3" />
					Show all
				</button>
				<button
					className={cn(
						ALL_BUTTON,
						"bg-moco-tab-off text-white shadow-[0_3px_0_rgb(0_0_0/35%)] hover:brightness-125"
					)}
					disabled={rows.every(({ cat }) => hidden.includes(cat))}
					onClick={() => onSetAll(false)}
					title="Turn everything off, on every map"
					type="button"
				>
					<EyeOffIcon aria-hidden="true" className="size-4 stroke-3" />
					Hide all
				</button>
			</div>
			{everySpawn ? (
				<div className="rounded-xl bg-muted p-1">
					<SettingSwitch
						hint={
							everySpawn.on
								? "One pin each, on every map"
								: "Close pins share a count"
						}
						label="Every spawn at once"
						on={everySpawn.on}
						onToggle={everySpawn.onToggle}
					/>
				</div>
			) : null}
			{settings && onSetting ? (
				<EveryMap
					foundCount={foundCount}
					onClearFound={onClearFound}
					onSetting={onSetting}
					settings={settings}
				/>
			) : null}
			{anyFilters ? (
				<p className="px-1 font-semibold text-muted-foreground text-xs leading-snug">
					What you switch off stays off on every map, also after a reload.
				</p>
			) : null}

			{jobsOnMap ? (
				<div className="flex items-center gap-2.5 rounded-2xl bg-moco-orange p-2.5 text-white">
					<ListChecksIcon
						aria-hidden="true"
						className="size-6 shrink-0 stroke-[2.5]"
					/>
					<p className="min-w-0 flex-1 font-bold text-sm leading-tight">
						<span className="block font-black font-heading text-[0.65rem] text-white/80 uppercase tracking-wider">
							Only showing
						</span>
						<span className="block">
							Monsters of {jobsOnMap.count} daily{" "}
							{jobsOnMap.count === 1 ? "job" : "jobs"}
						</span>
					</p>
					<button
						aria-label="Show every pin again"
						className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 outline-none hover:bg-white/35 focus-visible:ring-3 focus-visible:ring-white/70"
						onClick={jobsOnMap.onShowAll}
						type="button"
					>
						<XIcon className="size-4 stroke-3" />
					</button>
				</div>
			) : null}

			{focused ? (
				<div className="flex items-center gap-2.5 rounded-2xl bg-moco-orange p-2.5 text-white">
					<GroupBadge
						cat={focused.cat}
						className="size-8"
						glyph={focused.glyph}
						iconUrl={focused.iconUrl}
						still={focused.still}
						type={focused.type}
					/>
					<p className="min-w-0 flex-1 font-bold text-sm leading-tight">
						<span className="block font-black font-heading text-[0.65rem] text-white/80 uppercase tracking-wider">
							Only showing
						</span>
						<span className="block truncate">{focused.name}</span>
					</p>
					<button
						aria-label="Show everything again"
						className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 outline-none hover:bg-white/35 focus-visible:ring-3 focus-visible:ring-white/70"
						onClick={() => onFocus(undefined)}
						type="button"
					>
						<XIcon className="size-4 stroke-3" />
					</button>
				</div>
			) : null}

			<ul className="flex flex-col gap-2">
				{rows.map(({ cat, count, glyph, groups, type }) => {
					const look = CATEGORY_STYLE[cat];
					const state = stateOf(cat);
					const on = state !== "off";
					const expanded = open.includes(cat);
					const shown =
						state === "some"
							? groups
									.filter((group) => !offItems.includes(group.id))
									.reduce((sum, group) => sum + group.count, 0)
							: count;
					return (
						<li
							className={cn(
								"rounded-xl transition-colors motion-reduce:transition-none",
								expanded && "bg-muted pb-px"
							)}
							key={cat}
						>
							{/* The game's filter row: purple, cyan while it is open. */}
							<div
								className={cn(
									"flex items-center rounded-lg transition-colors motion-reduce:transition-none",
									expanded &&
										"bg-moco-row-open text-moco-plate-ink shadow-[0_3px_0_#0090c4]",
									!expanded &&
										on &&
										"bg-moco-row text-white shadow-[0_3px_0_var(--moco-panel)]",
									!(expanded || on) && "bg-moco-tab-off text-white/60"
								)}
							>
								<CategoryToggle
									cat={cat}
									count={count}
									glyph={glyph}
									onToggle={() => onToggle(cat)}
									shown={shown}
									state={state}
									type={type}
								/>
								<button
									aria-expanded={expanded}
									aria-label={`${expanded ? "Hide" : "List"} ${look.plural.toLowerCase()}`}
									className="mr-1 flex size-9 shrink-0 items-center justify-center rounded-md text-current outline-none hover:bg-black/15 focus-visible:ring-3 focus-visible:ring-ring/60"
									onClick={() =>
										setOpen(
											expanded
												? open.filter((item) => item !== cat)
												: [...open, cat]
										)
									}
									type="button"
								>
									<ChevronDownIcon
										className={cn(
											"size-4 stroke-3 transition-transform motion-reduce:transition-none",
											expanded && "rotate-180"
										)}
									/>
								</button>
							</div>
							{expanded ? (
								<ul className="flex flex-col gap-0.5 px-1.5 pt-2 pb-1.5">
									{groups.map((group) => (
										<li key={group.id}>
											<GroupRow
												active={group.id === focus}
												group={group}
												on={on && !offItems.includes(group.id)}
												onPick={() =>
													onFocus(group.id === focus ? undefined : group.id)
												}
												onPreview={
													onPreviewItem ? () => onPreviewItem(group) : undefined
												}
												onToggle={() => onToggleItem(group.id)}
											/>
										</li>
									))}
								</ul>
							) : null}
						</li>
					);
				})}
			</ul>

			{unplaced.length > 0 ? <Unplaced groups={unplaced} /> : null}
		</div>
	);
}
