"use client";

import { cn } from "@mocodb/ui/lib/utils";
import { ArrowUpRightIcon, ChevronDownIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { entityHref } from "@/lib/kind-style";
import {
	CATEGORIES,
	type Category,
	GROUPABLE,
	type Stage,
	type StageGroup,
} from "@/lib/map/model";

import { CATEGORY_STYLE, CategoryBadge } from "./category-style";
import type { Shown } from "./use-map-filters";

const number = new Intl.NumberFormat("en");

/** From this many markers on, a category offers to show them ungrouped. */
const GROUP_SWITCH_FROM = 12;

/**
 * The on and off light of a category row. `some`: only part of the category is
 * on; the knob rests in the middle on a half strength fill.
 */
function Light({
	on,
	color,
	small = false,
	some = false,
}: {
	on: boolean;
	color: string;
	small?: boolean;
	some?: boolean;
}) {
	let knob: string | false = false;
	if (some) {
		knob = small ? "translate-x-1.5" : "translate-x-2";
	} else if (on) {
		knob = small ? "translate-x-3" : "translate-x-4";
	}
	let fill: string | undefined;
	if (some) {
		fill = `color-mix(in oklab, ${color} 60%, transparent)`;
	} else if (on) {
		fill = color;
	}
	return (
		<span
			aria-hidden="true"
			className={cn(
				"relative shrink-0 rounded-full transition-colors motion-reduce:transition-none",
				small ? "h-4 w-7" : "h-5 w-9",
				fill ? "" : "bg-foreground/15"
			)}
			style={fill ? { background: fill } : undefined}
		>
			<span
				className={cn(
					"absolute top-0.5 left-0.5 rounded-full bg-white shadow-[0_1px_0_rgb(29_5_42/35%)] transition-transform motion-reduce:transition-none",
					"flex items-center justify-center",
					small ? "size-3" : "size-4",
					knob
				)}
			>
				{some ? (
					<span
						className="h-0.5 w-2 rounded-full"
						style={{ background: color }}
					/>
				) : null}
			</span>
		</span>
	);
}

/**
 * The switch under a busy category: on, markers close together merge into a
 * count bubble; off, every marker keeps its own pin at every zoom.
 */
function GroupSwitch({
	color,
	grouped,
	onToggle,
	plural,
}: {
	color: string;
	grouped: boolean;
	onToggle: () => void;
	plural: string;
}) {
	return (
		<button
			aria-label={`Group nearby ${plural.toLowerCase()} into count bubbles`}
			aria-pressed={grouped}
			className="mx-1.5 mb-1.5 flex w-[calc(100%-0.75rem)] items-center gap-2.5 rounded-xl bg-card/70 py-1.5 pr-2.5 pl-3 text-left outline-none hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/60"
			onClick={onToggle}
			type="button"
		>
			<span className="min-w-0 flex-1">
				<span className="block font-black font-heading text-[0.7rem] text-heading uppercase tracking-wide">
					Group nearby
				</span>
				<span className="block truncate font-medium text-[0.7rem] text-muted-foreground leading-tight">
					{grouped ? "Close pins share a count" : "Every pin on its own"}
				</span>
			</span>
			<Light color={color} on={grouped} small />
		</button>
	);
}

/**
 * The switch of a whole category. When only some of its things are on it reads
 * as mixed, and a press turns all of them on.
 */
function CategoryToggle({
	cat,
	count,
	glyph,
	onToggle,
	shown,
	state,
}: {
	cat: Category;
	count: number;
	glyph: StageGroup["glyph"];
	onToggle: () => void;
	/** Markers still on when only some things are. */
	shown: number;
	state: Shown;
}) {
	const look = CATEGORY_STYLE[cat];
	const on = state !== "off";
	const some = state === "some";
	return (
		<button
			aria-label={
				some
					? `${look.plural}, ${shown} of ${count} markers shown. Show all`
					: `${look.plural}, ${count} markers`
			}
			aria-pressed={some ? "mixed" : on}
			className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-2.5 pr-1 pl-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
			onClick={onToggle}
			type="button"
		>
			<CategoryBadge
				cat={cat}
				className={cn(
					"size-9 shadow-[0_3px_0_rgb(29_5_42/30%)] transition-[filter,opacity]",
					!on && "opacity-45 grayscale"
				)}
				glyph={glyph}
			/>
			<span
				className={cn(
					"min-w-0 flex-1 truncate font-black font-heading text-sm uppercase tracking-wide",
					on ? "text-heading" : "text-muted-foreground"
				)}
			>
				{look.plural}
			</span>
			<span className="font-black font-heading text-muted-foreground text-xs tabular-nums">
				{some
					? `${number.format(shown)}/${number.format(count)}`
					: number.format(count)}
			</span>
			<Light color={look.color} on={on} some={some} />
		</button>
	);
}

/**
 * One thing in a category: the name picks it out on the map ("Only showing"),
 * the switch at the end shows or hides its pins on their own.
 */
function GroupRow({
	active,
	color,
	group,
	on,
	onPick,
	onToggle,
}: {
	active: boolean;
	color: string;
	group: StageGroup;
	on: boolean;
	onPick: () => void;
	onToggle: () => void;
}) {
	return (
		<div
			className={cn(
				"flex items-center rounded-xl transition-colors",
				active ? "bg-primary text-primary-foreground" : "text-foreground"
			)}
		>
			<button
				aria-pressed={active}
				className={cn(
					"flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl py-1.5 pr-1 pl-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
					!active && "hover:bg-card"
				)}
				onClick={onPick}
				title={`Only show ${group.name}`}
				type="button"
			>
				<CategoryBadge
					cat={group.cat}
					className={cn(
						"size-7 transition-[filter,opacity]",
						!on && "opacity-45 grayscale"
					)}
					glyph={group.glyph}
					iconUrl={group.iconUrl}
				/>
				<span
					className={cn(
						"min-w-0 flex-1 truncate font-bold text-sm",
						!(on || active) && "text-muted-foreground"
					)}
				>
					{group.name}
				</span>
				<span
					className={cn(
						"font-black font-heading text-xs tabular-nums",
						active ? "text-primary-foreground/80" : "text-muted-foreground"
					)}
				>
					{number.format(group.count)}
				</span>
			</button>
			<button
				aria-label={`${on ? "Hide" : "Show"} ${group.name}`}
				aria-pressed={on}
				className={cn(
					"flex h-10 w-12 shrink-0 items-center justify-center rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
					!active && "hover:bg-card"
				)}
				onClick={onToggle}
				type="button"
			>
				<Light color={color} on={on} small />
			</button>
		</div>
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
	allOn,
	compact = false,
	focus,
	hidden,
	loose = [],
	offItems = [],
	onFocus,
	onGroup,
	onSetAll,
	onToggle,
	onToggleItem,
	stage,
	stateOf,
}: {
	/** Every category on and nothing switched off on its own. */
	allOn: boolean;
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
	const unplaced = stage.unplaced.filter(
		(group) => !hidden.includes(group.cat)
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
				<h2 className="font-black font-heading text-heading text-sm uppercase tracking-wide">
					On this map
				</h2>
				<button
					className="rounded-lg px-2 py-1 font-black font-heading text-heading-accent text-xs uppercase tracking-wide outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60"
					onClick={() => onSetAll(!allOn)}
					type="button"
				>
					{allOn ? "Hide all" : "Show all"}
				</button>
			</div>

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
								"rounded-2xl transition-colors motion-reduce:transition-none",
								on ? "bg-muted" : "bg-muted/45"
							)}
							key={cat}
						>
							<div className="flex items-center">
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
									className="mr-1 flex size-9 shrink-0 items-center justify-center rounded-xl text-muted-foreground outline-none hover:bg-card hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60"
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
									color={look.color}
									grouped={!loose.includes(cat)}
									onToggle={() => onGroup(cat, loose.includes(cat))}
									plural={look.plural}
								/>
							) : null}
							{expanded ? (
								<ul className="flex flex-col gap-0.5 px-1.5 pb-1.5">
									{groups.map((group) => (
										<li key={group.id}>
											<GroupRow
												active={group.id === focus}
												color={look.color}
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
