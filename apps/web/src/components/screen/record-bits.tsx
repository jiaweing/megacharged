"use client";

import type { ShownStat } from "@mocodb/game-data/stats/registry";
import { cn } from "@mocodb/ui/lib/utils";
import type { ReactNode } from "react";

import { KIND_STYLE } from "@/lib/kind-style";
import type { EntryLink, StageGroup } from "@/lib/map/model";

import { HEAD, number } from "./panel-styles";

/**
 * The small parts every section of the record panel is built from: a titled
 * section, the stat tiles and table, a row that opens another record and a
 * plain fact row.
 */

const LEAD_STATS = 4;

/** What the panel can do on the screen it sits in. */
export interface RecordActions {
	/** Moves the map to a place and, with `focus`, shows only that thing on it. */
	onGo: (target: { area: string; focus?: string }) => void;
	/** Opens the map of an area with its daily jobs in the panel's Jobs tab. */
	onJobs: (area: string) => void;
	/** Opens another record in this panel. */
	onOpen: (link: EntryLink) => void;
	/** Shows only one group of the open map, or everything again. */
	onPickGroup: (group: StageGroup) => void;
}

export function Section({
	children,
	title,
}: {
	children: ReactNode;
	title: string;
}) {
	return (
		<section className="flex flex-col gap-2">
			<h3 className={HEAD}>{title}</h3>
			{children}
		</section>
	);
}

/**
 * A record's numbers come only through the stat registry
 * (@mocodb/game-data/stats): it keeps the columns a player understands, in
 * plain words with units and a short hint where the label needs one, and
 * leaves out internal tuning columns and anything whose meaning the data
 * cannot confirm.
 */
function StatLabel({ stat }: { stat: ShownStat }) {
	return (
		<>
			{stat.label}
			{stat.hint ? (
				<span className="mt-0.5 block font-medium text-[0.7rem] text-muted-foreground/80 leading-snug">
					{stat.hint}
				</span>
			) : null}
		</>
	);
}

/** The first numbers as tiles, the rest as a two column table. */
export function Numbers({ stats }: { stats: ShownStat[] }) {
	if (stats.length === 0) {
		return null;
	}
	const lead = stats.slice(0, LEAD_STATS);
	const rest = stats.slice(LEAD_STATS);
	return (
		<>
			<dl className="grid grid-cols-2 gap-2">
				{lead.map((stat, index) => (
					<div
						className={cn(
							"flex flex-col-reverse justify-end gap-1 rounded-xl bg-muted px-3 py-2.5 text-foreground",
							// An odd last tile takes the row, so no hole is left.
							lead.length % 2 === 1 && index === lead.length - 1 && "col-span-2"
						)}
						key={stat.source}
					>
						<dt className="font-label font-semibold text-muted-foreground text-xs">
							<StatLabel stat={stat} />
						</dt>
						<dd className="font-black font-heading text-2xl tabular-nums leading-none">
							{stat.value}
						</dd>
					</div>
				))}
			</dl>
			{rest.length > 0 ? <StatTable stats={rest} /> : null}
		</>
	);
}

export function StatTable({ stats }: { stats: ShownStat[] }) {
	return (
		<dl className="overflow-hidden rounded-xl">
			{stats.map((stat) => (
				<div
					className="flex items-baseline justify-between gap-4 px-3 py-2 odd:bg-muted even:bg-muted/45"
					key={stat.source}
				>
					<dt className="font-label font-medium text-muted-foreground text-sm">
						<StatLabel stat={stat} />
					</dt>
					<dd className="shrink-0 text-right font-bold font-label text-foreground text-sm tabular-nums">
						{stat.value}
					</dd>
				</div>
			))}
		</dl>
	);
}

/** A row that opens another record. */
export function RecordLink({
	count,
	link,
	onOpen,
	tag,
}: {
	count?: number;
	link: EntryLink;
	onOpen: (link: EntryLink) => void;
	tag?: string;
}) {
	const Icon = KIND_STYLE[link.kind].icon;
	return (
		<button
			className="flex w-full items-center gap-2.5 rounded-lg bg-muted px-2.5 py-2 text-left text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
			onClick={() => onOpen(link)}
			type="button"
		>
			<Icon
				aria-hidden="true"
				className="size-4 shrink-0 stroke-[2.5] text-heading-accent"
			/>
			<span className="min-w-0 flex-1 truncate font-semibold text-sm">
				{link.name}
			</span>
			{tag ? (
				<span className="shrink-0 font-label font-medium text-muted-foreground text-xs">
					{tag}
				</span>
			) : null}
			{count === undefined ? null : (
				<span className="shrink-0 font-bold font-label text-count text-xs tabular-nums">
					{number.format(count)}
				</span>
			)}
		</button>
	);
}

export function Fact({ label, value }: { label: string; value: ReactNode }) {
	return (
		<div className="flex items-baseline justify-between gap-4 px-3 py-2 odd:bg-muted even:bg-muted/45">
			<dt className="font-label font-medium text-muted-foreground text-sm">
				{label}
			</dt>
			<dd className="text-right font-bold font-label text-foreground text-sm">
				{value}
			</dd>
		</div>
	);
}
