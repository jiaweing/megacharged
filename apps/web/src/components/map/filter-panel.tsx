"use client";

import { cn } from "@mocodb/ui/lib/utils";
import {
	ArrowUpRightIcon,
	ChevronDownIcon,
	RotateCcwIcon,
	XIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { entityHref } from "@/lib/kind-style";
import {
	CATEGORIES,
	type Category,
	GROUPABLE,
	type Stage,
	type StageGroup,
} from "@/lib/map/model";

import { CATEGORY_STYLE, CategoryBadge } from "./category-style";
import { CategoryToggle, GroupRow, GroupSwitch } from "./filter-rows";
import type { Shown } from "./use-map-filters";

/** From this many markers on, a category offers to show them ungrouped. */
const GROUP_SWITCH_FROM = 12;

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
			</p>
			<ul className="flex flex-col gap-0.5">
				{groups.map((group) => {
					const row = (
						<>
							<CategoryBadge
								cat={group.cat}
								className="size-7"
								glyph={group.glyph}
								iconUrl={group.iconUrl}
							/>
							<span className="min-w-0 flex-1 truncate font-bold text-sm">
								{group.name}
							</span>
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
									<ArrowUpRightIcon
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
	focus,
	hidden,
	loose = [],
	offItems = [],
	onFocus,
	onGroup,
	onReset,
	onSetAll,
	onToggle,
	onToggleItem,
	stage,
	stateOf,
}: {
	/** Anything is switched off, on this map or another: the reset shows. */
	anyFilters?: boolean;
	/** The phone sheet: every category starts folded. */
	compact?: boolean;
	focus?: string;
	hidden: readonly Category[];
	/** Categories shown one pin per marker, with no count bubbles. */
	loose?: readonly Category[];
	/** Things switched off one by one inside a category that is on. */
	offItems?: readonly string[];
	onFocus: (group: string | undefined) => void;
	/** Turns the count bubbles of one category on or off. Without it, the switch is not shown. */
	onGroup?: (cat: Category, grouped: boolean) => void;
	/** Everything on again, on every map. */
	onReset?: () => void;
	onSetAll: (on: boolean) => void;
	onToggle: (cat: Category) => void;
	onToggleItem: (group: string) => void;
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

	const rows = CATEGORIES.map((cat) => {
		const groups = stage.groups.filter((group) => group.cat === cat);
		return {
			cat,
			count: groups.reduce((sum, group) => sum + group.count, 0),
			groups,
		};
	}).filter((row) => row.count > 0);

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
			<div className="flex items-center justify-between gap-3 px-1">
				<h2 className="shrink-0 whitespace-nowrap font-black font-heading text-heading text-sm uppercase italic tracking-wide">
					On this map
				</h2>
				<div className="flex items-center gap-1">
					{anyFilters && onReset ? (
						<button
							className="flex items-center gap-1.5 whitespace-nowrap rounded-md bg-heading-accent/12 px-2.5 py-1.5 font-black font-heading text-heading-accent text-xs uppercase italic tracking-wide outline-none hover:bg-heading-accent/20 focus-visible:ring-3 focus-visible:ring-ring/60"
							onClick={onReset}
							title="Turn every filter back on, on every map"
							type="button"
						>
							<RotateCcwIcon aria-hidden="true" className="size-3.5 stroke-3" />
							Reset filters
						</button>
					) : null}
					{rows.some(({ cat }) => !hidden.includes(cat)) ? (
						<button
							className="whitespace-nowrap rounded-md px-2 py-1.5 font-black font-heading text-muted-foreground text-xs uppercase italic tracking-wide outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60"
							onClick={() => onSetAll(false)}
							type="button"
						>
							Hide all
						</button>
					) : null}
				</div>
			</div>
			{anyFilters ? (
				<p className="px-1 font-semibold text-muted-foreground text-xs leading-snug">
					Your filters apply to every map and stay after a reload.
				</p>
			) : null}

			{focused ? (
				<div className="flex items-center gap-2.5 rounded-2xl bg-moco-orange p-2.5 text-white">
					<CategoryBadge
						cat={focused.cat}
						className="size-8"
						glyph={focused.glyph}
						iconUrl={focused.iconUrl}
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
				{rows.map(({ cat, count, groups }) => {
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
									glyph={stage.glyphs[cat]}
									onToggle={() => onToggle(cat)}
									shown={shown}
									state={state}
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
							{onGroup &&
							on &&
							count >= GROUP_SWITCH_FROM &&
							GROUPABLE.includes(cat) ? (
								<GroupSwitch
									grouped={!loose.includes(cat)}
									onToggle={() => onGroup(cat, loose.includes(cat))}
									plural={look.plural}
								/>
							) : null}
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
