"use client";

import { cn } from "@mocodb/ui/lib/utils";
import { ChevronDownIcon, XIcon } from "lucide-react";
import { useState } from "react";

import {
	CATEGORIES,
	type Category,
	type Stage,
	type StageGroup,
} from "@/lib/map/model";

import { CATEGORY_STYLE, CategoryBadge } from "./category-style";

const number = new Intl.NumberFormat("en");

/** The on and off light of a category row. */
function Light({ on, color }: { on: boolean; color: string }) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"relative h-5 w-9 shrink-0 rounded-full transition-colors motion-reduce:transition-none",
				on ? "" : "bg-foreground/15"
			)}
			style={on ? { background: color } : undefined}
		>
			<span
				className={cn(
					"absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow-[0_1px_0_rgb(29_5_42/35%)] transition-transform motion-reduce:transition-none",
					on && "translate-x-4"
				)}
			/>
		</span>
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
 * Side panel list: one row per marker category with a switch, and under it the
 * things in that category. Picking one shows only its markers.
 */
export function FilterPanel({
	focus,
	hidden,
	onFocus,
	onSetAll,
	onToggle,
	stage,
}: {
	focus?: string;
	hidden: readonly Category[];
	onFocus: (group: string | undefined) => void;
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
			<p className="rounded-2xl bg-muted p-4 font-semibold text-muted-foreground text-sm">
				The game data places no spawns or landmarks on this map.
			</p>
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
						className="size-8 shadow-[0_0_0_2px_#ffffff]"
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
											"size-9 shadow-[0_0_0_2px_#ffffff,0_3px_0_2px_rgb(29_5_42/30%)] transition-[filter,opacity]",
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
		</div>
	);
}
