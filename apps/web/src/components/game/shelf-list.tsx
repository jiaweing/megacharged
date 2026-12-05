"use client";

import type { EntitySummary } from "@mocodb/game-data/api";
import { Button } from "@mocodb/ui/components/button";
import { cn } from "@mocodb/ui/lib/utils";
import { FilterIcon } from "lucide-react";
import { useDeferredValue, useState } from "react";

import { leadStat } from "@/lib/kind-style";
import type { KindGlyphs } from "@/lib/map/glyphs";

import { EntityCard } from "./bits";

const PAGE = 60;

type Sort = "name" | "stat";

const leadNumber = (item: EntitySummary): number => {
	const value = leadStat(item.stats)?.value;
	return typeof value === "number" ? value : Number.NEGATIVE_INFINITY;
};

/** The entries of one shelf with a quick filter, a sort and paging. */
export function ShelfList({
	glyphs,
	items,
	statLabel,
}: {
	/** Legend signs for entries without an icon of their own. */
	glyphs?: KindGlyphs;
	items: EntitySummary[];
	statLabel?: string;
}) {
	const [filter, setFilter] = useState("");
	const [sort, setSort] = useState<Sort>("name");
	const [limit, setLimit] = useState(PAGE);
	const deferred = useDeferredValue(filter.trim().toLowerCase());

	const matches = items.filter(
		(item) =>
			deferred === "" ||
			item.name.toLowerCase().includes(deferred) ||
			item.key.toLowerCase().includes(deferred)
	);
	const sorted =
		sort === "stat"
			? [...matches].sort((a, b) => leadNumber(b) - leadNumber(a))
			: matches;
	const shown = sorted.slice(0, limit);

	return (
		<div className="flex flex-col gap-6">
			<div className="flex flex-col gap-3 sm:flex-row sm:items-center">
				<label className="flex h-12 shrink-0 items-center gap-3 rounded-2xl bg-card px-4 shadow-[0_4px_0_var(--surface-lip)] focus-within:ring-3 focus-within:ring-ring/50 sm:flex-1">
					<FilterIcon
						aria-hidden="true"
						className="size-4.5 shrink-0 stroke-[2.75] text-heading-accent"
					/>
					<span className="sr-only">Filter this shelf</span>
					<input
						className="h-full min-w-0 flex-1 bg-transparent font-semibold text-base outline-none placeholder:text-muted-foreground"
						onChange={(event) => {
							setFilter(event.target.value);
							setLimit(PAGE);
						}}
						placeholder={`Filter ${items.length} entries`}
						type="search"
						value={filter}
					/>
				</label>
				{statLabel ? (
					<fieldset className="flex gap-1.5 border-0 px-1">
						<legend className="sr-only">Sort</legend>
						{(
							[
								["name", "A to Z"],
								["stat", `Most ${statLabel.toLowerCase()}`],
							] as const
						).map(([value, label]) => (
							<button
								aria-pressed={sort === value}
								className={cn(
									"moco-slab h-10 whitespace-nowrap px-4 font-black font-heading text-xs uppercase tracking-wide outline-none [--slab-skew:-12deg] focus-visible:ring-3 focus-visible:ring-ring/60",
									sort === value
										? "text-moco-plate-ink [--slab-lip:var(--moco-plate-lip)] [--slab:var(--moco-plate)]"
										: "text-[#9fe6fb] [--slab-depth:0px] [--slab:var(--moco-tab-off)] hover:text-white"
								)}
								key={value}
								onClick={() => setSort(value)}
								type="button"
							>
								{label}
							</button>
						))}
					</fieldset>
				) : null}
			</div>

			{shown.length > 0 ? (
				<ul className="grid gap-4 *:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
					{shown.map((item) => (
						<li key={item.slug}>
							<EntityCard glyphs={glyphs} item={item} />
						</li>
					))}
				</ul>
			) : (
				<p className="rounded-2xl bg-muted p-6 font-black font-heading text-heading text-lg uppercase">
					Nothing on this shelf matches “{filter}”.
				</p>
			)}

			{sorted.length > shown.length ? (
				<div className="flex justify-center">
					<Button
						onClick={() => setLimit((n) => n + PAGE)}
						size="lg"
						variant="secondary"
					>
						Show more ({sorted.length - shown.length} left)
					</Button>
				</div>
			) : null}
		</div>
	);
}
