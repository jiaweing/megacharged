"use client";

import { cn } from "@mocodb/ui/lib/utils";

import { number } from "@/components/screen/panel-styles";
import type { MarkerType } from "@/lib/map/marker-types";
import type { Category, StageGroup } from "@/lib/map/model";

import { CATEGORY_STYLE, CategoryBadge } from "./category-style";
import { GroupBadge } from "./group-badge";
import type { Shown } from "./use-map-filters";

/** The rows and switches of the map filter panel (filter-panel.tsx). */

/**
 * Pressing a switch: the knob swells past the track and turns to clear glass,
 * the track showing through, then springs back when let go. Its button carries
 * `group/switch`.
 */
const KNOB_PRESSED =
	"group-active/switch:scale-x-[1.3] group-active/switch:scale-y-[1.5] group-active/switch:bg-white/30 group-active/switch:shadow-[inset_0_0_0_1px_rgb(255_255_255/75%),inset_0_2px_2px_rgb(255_255_255/70%),inset_0_-2px_3px_rgb(0_0_0/12%),0_3px_10px_rgb(0_0_0/28%)] group-active/switch:backdrop-blur-[1.5px] group-active/switch:backdrop-saturate-150";

/**
 * The on and off switch of a row, long like the Liquid Glass switch: a long
 * pill track, teal when on, with a long capsule knob riding inside it that
 * springs across. `some`: only part of the category is on; the knob rests in
 * the middle on a half strength track. The category colour lives on the row's
 * icon, not here.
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
		knob = small ? "translate-x-[0.4375rem]" : "translate-x-[0.5625rem]";
	} else if (on) {
		knob = small ? "translate-x-[0.875rem]" : "translate-x-[1.125rem]";
	}
	let track = "bg-black/45";
	if (some) {
		track = "bg-moco-teal/55";
	} else if (on) {
		track = "bg-moco-teal";
	}
	return (
		<span
			aria-hidden="true"
			className={cn(
				"relative shrink-0 rounded-full transition-colors duration-300 motion-reduce:transition-none",
				small ? "h-5 w-11" : "h-6 w-13",
				track
			)}
		>
			<span
				className={cn(
					"absolute top-0.5 left-0.5 rounded-full bg-moco-knob shadow-[0_1px_3px_rgb(0_0_0/30%),0_1px_0_rgb(0_0_0/18%)] transition-[translate,scale,background-color,box-shadow] duration-400 ease-[cubic-bezier(0.34,1.45,0.64,1)] motion-reduce:transition-none",
					small ? "h-4 w-6.5" : "h-5 w-7.5",
					!(on || some) && "saturate-50",
					knob,
					KNOB_PRESSED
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
			className="group/switch flex w-full items-center gap-2.5 rounded-lg py-1.5 pr-2.5 pl-3 text-left outline-none hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/60"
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
			className="group/switch flex min-w-0 flex-1 items-center gap-3 rounded-lg py-2 pr-1.5 pl-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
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
 * One thing in a category: the name picks it out on the map ("Only showing")
 * and opens its record when it has one, the switch at the end shows or hides
 * its pins on their own. `onPreview`: the pointer or focus came to the name,
 * so a record it opens can start loading.
 */
export function GroupRow({
	active,
	group,
	on,
	onPick,
	onPreview,
	onToggle,
}: {
	active: boolean;
	group: StageGroup;
	on: boolean;
	onPick: () => void;
	onPreview?: () => void;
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
				onFocus={onPreview}
				onPointerEnter={onPreview}
				title={`Only show ${group.name}`}
				type="button"
			>
				<GroupBadge
					cat={group.cat}
					className={cn(
						"size-7 transition-[filter,opacity]",
						!on && "opacity-45 grayscale"
					)}
					glyph={group.glyph}
					iconUrl={group.iconUrl}
					sizes="28px"
					still={group.still}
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
					"group/switch flex h-10 w-12 shrink-0 items-center justify-center rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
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
