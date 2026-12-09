"use client";

import type { EntitySummary } from "@mocodb/game-data/api";
import { type EntityKind, KIND_INFO } from "@mocodb/game-data/kinds";
import { LEADERBOARDS_PATH } from "@mocodb/game-data/site";
import { leadStat } from "@mocodb/game-data/stats/registry";
import { cn } from "@mocodb/ui/lib/utils";
import {
	ChevronLeftIcon,
	ChevronRightIcon,
	HistoryIcon,
	type LucideIcon,
	RotateCwIcon,
	TrophyIcon,
} from "lucide-react";
import Link from "next/link";
import { type RefObject, useMemo, useState } from "react";

import { KindTile } from "@/components/game/bits";
import type { RecordItem } from "@/components/records/record-art";
import { RecordCollection } from "@/components/records/record-collection";
import { KIND_STYLE } from "@/lib/kind-style";
import type { KindGlyphs } from "@/lib/map/glyphs";
import { useRecords } from "@/lib/records/use-records";
import { KIND_GROUPS } from "@/lib/screen/panel-path";

import { HEAD, number, ROW } from "./panel-styles";

const PAGE = 48;

type Sort = "name" | "stat";

/** The stored number behind a card's lead stat, for the "Most ..." sort. */
const leadNumber = (item: EntitySummary): number => {
	const source = leadStat(item.kind, item.stats)?.shown.source;
	const value = item.stats.find((stat) => stat.source === source)?.value;
	return typeof value === "number" ? value : Number.NEGATIVE_INFINITY;
};

/** The inside of a row of the browse index that opens a page of game data. */
function IndexRowBody({
	count,
	icon: Icon,
	note,
	title,
}: {
	count?: number;
	icon: LucideIcon;
	note: string;
	title: string;
}) {
	return (
		<>
			<span
				aria-hidden="true"
				className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-moco-night text-white"
			>
				<Icon className="size-5 stroke-[2.5]" />
			</span>
			<span className="min-w-0 flex-1">
				<span className="block text-balance font-black font-heading text-[0.95rem] text-heading uppercase leading-none tracking-tight">
					{title}
				</span>
				<span className="mt-1 block font-label font-medium text-muted-foreground text-xs leading-none">
					{note}
				</span>
			</span>
			{count === undefined ? null : (
				<span className="font-bold font-label text-count text-xs tabular-nums">
					{number.format(count)}
				</span>
			)}
			<ChevronRightIcon
				aria-hidden="true"
				className="size-4 shrink-0 stroke-3 text-muted-foreground"
			/>
		</>
	);
}

/** Every kind of record in its four groups, each with its count. */
export function BrowseIndex({
	counts,
	glyphs,
	latest,
	onOpenKind,
	onOpenVersions,
	versionCount,
}: {
	counts: Partial<Record<EntityKind, number>>;
	glyphs: KindGlyphs;
	/** The newest game version in the data. */
	latest?: string;
	onOpenKind: (kind: EntityKind) => void;
	onOpenVersions: () => void;
	/** How many game versions Megacharged has read; the row shows from two up. */
	versionCount: number;
}) {
	return (
		<div className="flex flex-col gap-5">
			{KIND_GROUPS.map((group) => {
				const kinds = group.kinds.filter((kind) => (counts[kind] ?? 0) > 0);
				if (kinds.length === 0) {
					return null;
				}
				return (
					<section className="flex flex-col gap-2" key={group.id}>
						<h3 className={cn(HEAD, "px-1")}>{group.label}</h3>
						<ul className="grid grid-cols-2 gap-2">
							{kinds.map((kind) => (
								<li key={kind}>
									<button
										className="flex w-full items-center gap-2.5 rounded-xl bg-muted p-2 text-left text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60 motion-reduce:transition-none"
										onClick={() => onOpenKind(kind)}
										type="button"
									>
										<KindTile
											className="rotate-0 [&_img]:rotate-0 [&_span]:rotate-0"
											glyph={glyphs[kind]}
											kind={kind}
											plate
											size="sm"
										/>
										<span className="min-w-0 flex-1">
											<span className="block text-balance font-black font-heading text-[0.95rem] text-heading uppercase leading-none tracking-tight">
												{KIND_INFO[kind].plural}
											</span>
											<span className="mt-1 block font-bold font-label text-count text-xs tabular-nums leading-none">
												{number.format(counts[kind] ?? 0)}
											</span>
										</span>
									</button>
								</li>
							))}
						</ul>
					</section>
				);
			})}
			<section className="flex flex-col gap-2">
				<h3 className={cn(HEAD, "px-1")}>Game data</h3>
				<Link className={ROW} href={LEADERBOARDS_PATH}>
					<IndexRowBody
						icon={TrophyIcon}
						note="Score and time goals of rifts and dojos"
						title="Leaderboards"
					/>
				</Link>
				{versionCount > 1 ? (
					<button className={ROW} onClick={onOpenVersions} type="button">
						<IndexRowBody
							count={versionCount}
							icon={HistoryIcon}
							note={latest ? `Latest ${latest}` : "What changed in each one"}
							title="Game versions"
						/>
					</button>
				) : null}
			</section>
		</div>
	);
}

/** One kind as a grid of pictures, sorted, a page at a time. */
export function BrowseKind({
	glyphs,
	gridClassName,
	kind,
	onBack,
	onOpenRecord,
	scrollRoot,
	seed,
	selectedId,
}: {
	glyphs: KindGlyphs;
	/** How many cards across, for the width the list is shown at. */
	gridClassName: string;
	kind: EntityKind;
	onBack: () => void;
	onOpenRecord: (record: RecordItem) => void;
	scrollRoot?: RefObject<HTMLElement | null>;
	/** The list the page was opened with, when it is this kind. */
	seed?: EntitySummary[];
	selectedId?: string;
}) {
	const fetched = useRecords(kind);
	const items = seed ?? fetched.records;
	const status = seed ? "ready" : fetched.status;
	const [sort, setSort] = useState<Sort>("name");
	const [limit, setLimit] = useState(PAGE);
	const info = KIND_INFO[kind];
	// The registry names the sort when one helps ("Most damage"); a kind
	// whose lead stat sorts nothing useful gets A to Z only.
	const sortLabel = useMemo(
		() =>
			items
				.map((item) => leadStat(item.kind, item.stats)?.rule.sortLabel)
				.find(Boolean),
		[items]
	);
	const sorted = useMemo(
		() =>
			sort === "stat"
				? [...items].sort((a, b) => leadNumber(b) - leadNumber(a))
				: items,
		[items, sort]
	);
	const shown = sorted.slice(0, limit);

	return (
		<div className="flex flex-col gap-3">
			<div className="flex items-center gap-2">
				<button
					aria-label="Back to every kind"
					className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
					onClick={onBack}
					type="button"
				>
					<ChevronLeftIcon className="size-4.5 stroke-3" />
				</button>
				<h2 className="min-w-0 flex-1 truncate text-2xl">{info.plural}</h2>
				{status === "ready" ? (
					<span className="font-bold font-label text-count text-sm tabular-nums">
						{number.format(items.length)}
					</span>
				) : null}
			</div>
			<p className="font-label font-medium text-muted-foreground text-xs/snug">
				{KIND_STYLE[kind].blurb}
			</p>

			{sortLabel && items.length > 1 ? (
				<fieldset className="flex gap-1.5 border-0">
					<legend className="sr-only">Sort</legend>
					{(
						[
							["name", "A to Z"],
							["stat", sortLabel],
						] as const
					).map(([value, label]) => (
						<button
							aria-pressed={sort === value}
							className={cn(
								"h-8 rounded-lg px-3 font-bold font-label text-xs outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/60 motion-reduce:transition-none",
								sort === value
									? "bg-moco-cyan text-[#06222e]"
									: "bg-muted text-muted-foreground hover:text-foreground"
							)}
							key={value}
							onClick={() => {
								setSort(value);
								setLimit(PAGE);
							}}
							type="button"
						>
							{label}
						</button>
					))}
				</fieldset>
			) : null}

			{status === "error" ? (
				<div className="flex flex-col items-start gap-3 rounded-xl bg-muted p-4">
					<p className="font-label font-medium text-foreground text-sm">
						The {info.plural.toLowerCase()} did not load. The game data server
						did not answer.
					</p>
					<button
						className="flex h-8 items-center gap-1.5 rounded-lg bg-moco-action px-3 font-bold font-label text-white text-xs outline-none hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/60"
						onClick={fetched.reload}
						type="button"
					>
						<RotateCwIcon className="size-3.5 stroke-3" />
						Try again
					</button>
				</div>
			) : null}

			{status === "loading" ? (
				<p
					aria-live="polite"
					className="font-label font-medium text-muted-foreground text-sm"
				>
					Loading the {info.plural.toLowerCase()}.
				</p>
			) : null}

			{status === "ready" ? (
				<RecordCollection
					className={cn("gap-2", gridClassName)}
					glyphs={glyphs}
					label={info.plural}
					layout="grid"
					onSelect={onOpenRecord}
					records={shown}
					scrollRoot={scrollRoot}
					selectedId={selectedId}
				/>
			) : null}

			{sorted.length > shown.length ? (
				<button
					className="h-10 rounded-xl bg-muted font-bold font-label text-foreground text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
					onClick={() => setLimit((n) => n + PAGE)}
					type="button"
				>
					Show {Math.min(PAGE, sorted.length - shown.length)} more of{" "}
					{number.format(sorted.length - shown.length)}
				</button>
			) : null}
		</div>
	);
}
