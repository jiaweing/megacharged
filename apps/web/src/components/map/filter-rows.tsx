"use client";

import { cn } from "@mocodb/ui/lib/utils";

import type { Category, StageGroup } from "@/lib/map/model";

import { CATEGORY_STYLE, CategoryBadge } from "./category-style";
import type { Shown } from "./use-map-filters";

/** The rows and switches of the map filter panel (filter-panel.tsx). */

const number = new Intl.NumberFormat("en");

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
export function GroupSwitch({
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
export function CategoryToggle({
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
export function GroupRow({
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
