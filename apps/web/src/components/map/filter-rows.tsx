"use client";

import { cn } from "@mocodb/ui/lib/utils";

import type { MarkerType } from "@/lib/map/marker-types";
import type { Category, StageGroup } from "@/lib/map/model";

import { CATEGORY_STYLE, CategoryBadge } from "./category-style";
import type { Shown } from "./use-map-filters";

/** The rows and switches of the map filter panel (filter-panel.tsx). */

const number = new Intl.NumberFormat("en");

/**
 * The on and off switch of a row, drawn like the game's (settings_toggle in
 * ui.sc): a straight track, teal when on, with a square purple knob that
 * stands a little taller than the track. `some`: only part of the category is
 * on; the knob rests in the middle on a half strength track. The category
 * colour lives on the row's icon, not here.
 */
function Light({
	on,
	small = false,
	some = false,
}: {
	on: boolean;
	small?: boolean;
	some?: boolean;
}) {
	let knob: string | false = false;
	if (some) {
		knob = small ? "translate-x-[0.45rem]" : "translate-x-[0.6rem]";
	} else if (on) {
		knob = small ? "translate-x-[0.9rem]" : "translate-x-[1.2rem]";
	}
	let track = "bg-black/45";
	if (some) {
		track = "bg-moco-teal/55";
	} else if (on) {
		track = "bg-moco-teal shadow-[inset_0_0_0_2px_rgb(0_176_146/55%)]";
	}
	return (
		<span
			aria-hidden="true"
			className={cn(
				"relative shrink-0 rounded-[0.3rem] transition-colors motion-reduce:transition-none",
				small ? "h-3.5 w-7" : "h-4.5 w-9",
				track
			)}
		>
			<span
				className={cn(
					"absolute -top-[0.2rem] left-0 rounded-[0.25rem] bg-moco-knob shadow-[0_2px_0_#6b1a9c] transition-transform motion-reduce:transition-none",
					small ? "h-[1.15rem] w-[0.85rem]" : "h-[1.4rem] w-[1.05rem]",
					!(on || some) && "saturate-50",
					knob
				)}
			/>
		</span>
	);
}

/**
 * One switch of the map settings: a name, what it does right now, and the
 * game's toggle. A setting counts for every marker type on every map.
 */
export function SettingSwitch({
	hint,
	label,
	on,
	onToggle,
}: {
	hint: string;
	label: string;
	on: boolean;
	onToggle: () => void;
}) {
	return (
		<button
			aria-label={`${label}. ${hint}`}
			aria-pressed={on}
			className="flex w-full items-center gap-2.5 rounded-lg py-1.5 pr-2.5 pl-3 text-left outline-none hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/60"
			onClick={onToggle}
			type="button"
		>
			<span className="min-w-0 flex-1">
				<span className="block font-black font-heading text-heading text-xs uppercase italic tracking-wide">
					{label}
				</span>
				<span className="block truncate font-medium text-[0.7rem] text-muted-foreground leading-tight">
					{hint}
				</span>
			</span>
			<Light on={on} small />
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
	type,
}: {
	cat: Category;
	count: number;
	glyph: StageGroup["glyph"];
	onToggle: () => void;
	/** Markers still on when only some things are. */
	shown: number;
	state: Shown;
	/** The category's lead type, whose sign the row shows. */
	type: MarkerType;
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
			className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-2 pr-1.5 pl-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
			onClick={onToggle}
			type="button"
		>
			<CategoryBadge
				cat={cat}
				className={cn(
					"size-9 shadow-[0_2px_0_rgb(29_5_42/35%)] transition-[filter,opacity]",
					!on && "opacity-45 grayscale"
				)}
				glyph={glyph}
				type={type}
			/>
			<span
				className={cn(
					"min-w-0 flex-1 truncate font-black font-heading text-sm uppercase italic tracking-wide"
				)}
			>
				{look.plural}
			</span>
			<span className="font-black font-heading text-xs tabular-nums opacity-85">
				{some
					? `${number.format(shown)}/${number.format(count)}`
					: number.format(count)}
			</span>
			<Light on={on} some={some} />
		</button>
	);
}

/**
 * One thing in a category: the name picks it out on the map ("Only showing"),
 * the switch at the end shows or hides its pins on their own.
 */
export function GroupRow({
	active,
	group,
	on,
	onPick,
	onToggle,
}: {
	active: boolean;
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
					type={group.type}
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
				<Light on={on} small />
			</button>
		</div>
	);
}
