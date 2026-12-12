"use client";

import type { EntityDetail } from "@mocodb/game-data/api";
import type { Stat } from "@mocodb/game-data/entity";
import { showStats } from "@mocodb/game-data/stats/registry";
import { cn } from "@mocodb/ui/lib/utils";
import { MapPinIcon } from "lucide-react";
import { useState } from "react";

import {
	creatureOf,
	groupSpawns,
	mapParam,
	mergePlaces,
	type PlaceChoice,
	placeTag,
	refId,
	toLinks,
} from "@/lib/map/entry-links";
import type { Stage } from "@/lib/map/model";
import { sameStats, variantTags } from "@/lib/variants";

import { number } from "./panel-styles";
import { type RecordActions, Section, StatTable } from "./record-bits";

/** The sections of a monster, boss or event: where it spawns and its variants. */

const FIRST_PLACES = 8;

/** Where a monster, boss or event spawns: each place moves the map to it. */
export function Places({
	actions,
	entity,
	stage,
}: {
	actions: RecordActions;
	entity: EntityDetail;
	stage: Stage;
}) {
	const [all, setAll] = useState(false);
	const groups = groupSpawns(creatureOf(entity).spawns, toLinks(entity));
	const places = mergePlaces(groups);
	const focus = `${entity.kind}:${entity.key}`;
	if (places.length === 0) {
		return (
			<Section title="Where to find it">
				<p className="font-label font-medium text-muted-foreground text-sm/snug">
					No released map places this one. It comes from a rift or dojo script
					or an event.
				</p>
			</Section>
		);
	}
	const here = (place: PlaceChoice) =>
		place.versions.some((version) => mapParam(version.link) === stage.param);
	const shown = all
		? places
		: places.filter((place, index) => index < FIRST_PLACES || here(place));
	return (
		<Section
			title={`Where to find it, ${places.length} ${places.length === 1 ? "place" : "places"}`}
		>
			<ul className="flex flex-col gap-1">
				{shown.map((place) => {
					const active = here(place);
					const target =
						place.versions.find(
							(version) => mapParam(version.link) === stage.param
						) ?? place.group;
					return (
						<li key={refId(place.versions[0]?.ref ?? place.group.ref)}>
							<button
								aria-current={active ? "true" : undefined}
								className={cn(
									"flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
									active
										? "bg-moco-cyan text-[#06222e]"
										: "bg-muted text-foreground hover:bg-accent"
								)}
								onClick={() =>
									actions.onGo({ area: mapParam(target.link), focus })
								}
								type="button"
							>
								<MapPinIcon
									aria-hidden="true"
									className={cn(
										"size-4 shrink-0 stroke-[2.75]",
										!active && "text-heading-accent"
									)}
								/>
								<span className="min-w-0 flex-1 truncate font-semibold text-sm">
									{target.link.name}
								</span>
								{placeTag(target.link) ? (
									<span className="shrink-0 font-label font-medium text-xs opacity-70">
										{placeTag(target.link)}
										{place.versions.length > 1
											? `, ${place.versions.length} versions`
											: ""}
									</span>
								) : null}
								<span
									className={cn(
										"shrink-0 font-bold font-label text-xs tabular-nums",
										!active && "text-count"
									)}
								>
									{target.sites.every((site) => site.randomEvent)
										? "Random event"
										: number.format(target.total)}
								</span>
							</button>
						</li>
					);
				})}
			</ul>
			{places.length > shown.length || all ? (
				<button
					className="self-start rounded-lg px-1 font-bold font-label text-heading-accent text-xs outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
					onClick={() => setAll(!all)}
					type="button"
				>
					{all ? "Fewer places" : `${places.length - shown.length} more places`}
				</button>
			) : null}
		</Section>
	);
}

export function Variants({ entity }: { entity: EntityDetail }) {
	const withStats = creatureOf(entity).variants.filter(
		(variant) => showStats(entity.kind, variant.stats, "variant").length > 0
	);
	const shownOf = (stats: Stat[]) =>
		JSON.stringify(showStats(entity.kind, stats, "variant"));
	if (
		withStats.length < 2 ||
		sameStats(withStats) ||
		new Set(withStats.map((variant) => shownOf(variant.stats))).size < 2
	) {
		return null;
	}
	const tags = variantTags(withStats);
	return (
		<Section title="Variants">
			<div className="flex flex-col gap-3">
				{withStats.map((variant) => (
					<div className="flex flex-col gap-1.5" key={variant.character}>
						<p className="font-black font-heading text-base text-heading uppercase leading-none">
							{tags.get(variant.character)}
						</p>
						<StatTable
							stats={showStats(entity.kind, variant.stats, "variant")}
						/>
					</div>
				))}
			</div>
		</Section>
	);
}
