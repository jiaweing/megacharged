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

const number = new Intl.NumberFormat("en");

/** From this many markers on, a category offers to show them ungrouped. */
const GROUP_SWITCH_FROM = 12;

/** The on and off light of a category row. */
function Light({
	on,
	color,
	small = false,
}: {
	on: boolean;
	color: string;
	small?: boolean;
}) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"relative shrink-0 rounded-full transition-colors motion-reduce:transition-none",
				small ? "h-4 w-7" : "h-5 w-9",
				on ? "" : "bg-foreground/15"
			)}
			style={on ? { background: color } : undefined}
		>
			<span
				className={cn(
					"absolute top-0.5 left-0.5 rounded-full bg-white shadow-[0_1px_0_rgb(29_5_42/35%)] transition-transform motion-reduce:transition-none",
					small ? "size-3" : "size-4",
					on && (small ? "translate-x-3" : "translate-x-4")
				)}
			/>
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

function GroupRow({
	active,
	group,
	onPick,
}: {
	active: boolean;
	group: StageGroup;
	onPick: () => void;
}) {
	return (
		<button
			aria-pressed={active}
			className={cn(
				"flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/60",
				active
					? "bg-primary text-primary-foreground"
					: "text-foreground hover:bg-card"
			)}
			onClick={onPick}
			type="button"
		>
			<CategoryBadge
				cat={group.cat}
				className="size-7"
				glyph={group.glyph}
				iconUrl={group.iconUrl}
			/>
			<span className="min-w-0 flex-1 truncate font-bold text-sm">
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
	focus,
	hidden,
	loose = [],
	onFocus,
	onGroup,
	onSetAll,
	onToggle,
	stage,
}: {
	focus?: string;
	hidden: readonly Category[];
	/** Categories shown one pin per marker, with no count bubbles. */
	loose?: readonly Category[];
	onFocus: (group: string | undefined) => void;
	/** Turns the count bubbles of one category on or off. Without it, the switch is not shown. */
	onGroup?: (cat: Category, grouped: boolean) => void;
	onSetAll: (on: boolean) => void;
	onToggle: (cat: Category) => void;
	stage: Stage;
}) {
	const [open, setOpen] = useState<readonly Category[]>(() => {
		const focused = stage.groups.find((group) => group.id === focus);
		return focused ? [focused.cat] : ["boss", "campaignBoss"];
	});

	const rows = CATEGORIES.map((cat) => {
		const groups = stage.groups.filter((group) => group.cat === cat);
		return {
			cat,
			count: groups.reduce((sum, group) => sum + group.count, 0),
			groups,
		};
	}).filter((row) => row.count > 0);

	const focused = stage.groups.find((group) => group.id === focus);
	const allOn = hidden.length === 0;

	if (rows.length === 0) {
		return (
			<div className="flex flex-col gap-2">
				<p className="rounded-2xl bg-muted p-4 font-semibold text-muted-foreground text-sm">
					The game data places no spawns or landmarks on this map.
				</p>
				{stage.unplaced.length > 0 ? (
					<Unplaced groups={stage.unplaced} />
				) : null}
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
					const on = !hidden.includes(cat);
					const expanded = open.includes(cat);
					return (
						<li
							className={cn(
								"rounded-2xl transition-colors motion-reduce:transition-none",
								on ? "bg-muted" : "bg-muted/45"
							)}
							key={cat}
						>
							<div className="flex items-center">
								<button
									aria-label={`${look.plural}, ${count} markers`}
									aria-pressed={on}
									className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-2.5 pr-1 pl-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
									onClick={() => onToggle(cat)}
									type="button"
								>
									<CategoryBadge
										cat={cat}
										className={cn(
											"size-9 shadow-[0_3px_0_rgb(29_5_42/30%)] transition-[filter,opacity]",
											!on && "opacity-45 grayscale"
										)}
										glyph={stage.glyphs[cat]}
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
										{number.format(count)}
									</span>
									<Light color={look.color} on={on} />
								</button>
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
												group={group}
												onPick={() =>
													onFocus(group.id === focus ? undefined : group.id)
												}
											/>
										</li>
									))}
								</ul>
							) : null}
						</li>
					);
				})}
			</ul>

			{stage.unplaced.length > 0 ? <Unplaced groups={stage.unplaced} /> : null}
		</div>
	);
}
