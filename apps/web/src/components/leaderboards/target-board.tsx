"use client";

import { KIND_INFO } from "@mocodb/game-data/kinds";
import type { TargetPlace } from "@mocodb/game-data/targets";
import { Input } from "@mocodb/ui/components/input";
import { cn } from "@mocodb/ui/lib/utils";
import { SearchIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useState } from "react";

import { SpeedrunLink } from "@/components/game/speedrun-link";
import { HEAD, number } from "@/components/screen/panel-styles";
import {
	BOARD_SORTS,
	type BoardSort,
	boardSections,
	filterPlaces,
	type KindFilter,
	kindCounts,
	type PlaceGroup,
} from "@/lib/game/leaderboards";
import { entityHref, kindHref } from "@/lib/kind-style";

import { TargetRow } from "./target-row";

const KIND_FILTERS: readonly { label: string; value: KindFilter }[] = [
	{ label: "All", value: "all" },
	{ label: KIND_INFO.rift.plural, value: "rift" },
	{ label: KIND_INFO.dojo.plural, value: "dojo" },
];

/**
 * Short enough to stay whole at 390 px between the search icon and the clear
 * button; the hidden label says the rest to screen readers.
 */
const SEARCH_PLACEHOLDER = "Name, world or weapon";

const PILL =
	"flex h-9 items-center gap-1.5 rounded-lg px-3 font-bold font-label text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/60 motion-reduce:transition-none";

function GroupHead({ group }: { group: PlaceGroup }) {
	const label = group.label ?? `No ${group.by.toLowerCase()}`;
	return (
		<h3 className="flex items-baseline gap-2 px-1">
			<span className={HEAD}>{group.by}</span>
			{group.worldSlug ? (
				<Link
					className="font-black font-heading text-heading text-lg uppercase leading-none tracking-tight underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
					href={entityHref("world", group.worldSlug)}
				>
					{label}
				</Link>
			) : (
				<span className="font-black font-heading text-heading text-lg uppercase leading-none tracking-tight">
					{label}
				</span>
			)}
			<span className="font-bold font-label text-count text-xs tabular-nums">
				{number.format(group.places.length)}
			</span>
		</h3>
	);
}

/**
 * Every released rift and dojo with its goals: searched, filtered by kind and
 * sorted on the page, rifts by world and dojos by weapon, each kind with its
 * link out to the community's runs on speedrun.com.
 */
export function TargetBoard({ places }: { places: TargetPlace[] }) {
	const [query, setQuery] = useState("");
	const [kind, setKind] = useState<KindFilter>("all");
	const [sort, setSort] = useState<BoardSort>("name");
	const searchId = useId();
	const sortId = useId();
	const counts = useMemo(() => kindCounts(places), [places]);
	const sections = useMemo(
		() => boardSections(filterPlaces(places, query, kind), sort),
		[places, query, kind, sort]
	);
	return (
		<div className="flex flex-col gap-6">
			<div className="flex flex-col gap-3 md:flex-row md:items-end">
				<div className="relative min-w-0 md:flex-1">
					<label className="sr-only" htmlFor={searchId}>
						Search rifts, dojos, worlds and weapons
					</label>
					<SearchIcon
						aria-hidden="true"
						className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 stroke-[2.75] text-muted-foreground"
					/>
					<Input
						className="pr-10 pl-9 [&::-webkit-search-cancel-button]:appearance-none"
						id={searchId}
						onChange={(event) => setQuery(event.target.value)}
						placeholder={SEARCH_PLACEHOLDER}
						type="search"
						value={query}
					/>
					{query ? (
						<button
							aria-label="Clear the search"
							className="absolute top-1/2 right-1.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60"
							onClick={() => setQuery("")}
							type="button"
						>
							<XIcon aria-hidden="true" className="size-4 stroke-[2.75]" />
						</button>
					) : null}
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<fieldset className="flex gap-1 rounded-xl bg-muted p-1">
						<legend className="sr-only">Show</legend>
						{KIND_FILTERS.map((item) => (
							<button
								aria-pressed={kind === item.value}
								className={cn(
									PILL,
									kind === item.value
										? "bg-moco-night text-white"
										: "text-muted-foreground hover:bg-accent hover:text-foreground"
								)}
								key={item.value}
								onClick={() => setKind(item.value)}
								type="button"
							>
								{item.label}
								<span className="tabular-nums opacity-75">
									{number.format(counts[item.value])}
								</span>
							</button>
						))}
					</fieldset>
					<label className="sr-only" htmlFor={sortId}>
						Sort
					</label>
					<select
						className="h-11 rounded-xl bg-input px-3 font-label font-semibold text-foreground text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
						id={sortId}
						onChange={(event) => setSort(event.target.value as BoardSort)}
						value={sort}
					>
						{BOARD_SORTS.map((item) => (
							<option key={item.value} value={item.value}>
								Sort: {item.label}
							</option>
						))}
					</select>
				</div>
			</div>

			{sections.length === 0 ? (
				<p className="rounded-xl bg-muted p-4 font-label font-medium text-foreground text-sm/snug">
					No rift or dojo with targets matches &ldquo;{query.trim()}&rdquo;. Try
					a shorter name, a world or a weapon.
				</p>
			) : null}

			{sections.map((section) => (
				<section className="flex flex-col gap-4" key={section.kind}>
					<div className="flex flex-col gap-2 border-border border-b pb-3 sm:flex-row sm:items-end sm:justify-between">
						<h2 className="flex items-baseline gap-2 text-2xl md:text-3xl">
							<Link
								className="underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
								href={kindHref(section.kind)}
							>
								{KIND_INFO[section.kind].plural}
							</Link>
							<span className="font-bold font-label text-base text-count tabular-nums">
								{number.format(section.total)}
							</span>
						</h2>
						<SpeedrunLink kind={section.kind} />
					</div>
					{section.groups.map((group) => (
						<div className="flex flex-col gap-2" key={group.id}>
							<GroupHead group={group} />
							<ul className="flex flex-col gap-2">
								{group.places.map((place) => (
									<TargetRow key={`${place.kind}:${place.key}`} place={place} />
								))}
							</ul>
						</div>
					))}
				</section>
			))}
		</div>
	);
}
