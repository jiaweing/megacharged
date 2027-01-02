"use client";

import type { EntityDetail, SpawnArea } from "@mocodb/game-data/api";
import { type SpawnRules, spawnEvery } from "@mocodb/game-data/spawn-rules";
import { useState } from "react";

import { mapParam, placeTag } from "@/lib/map/entry-links";
import type { Stage } from "@/lib/map/model";
import { type ApiStore, useApiValue } from "@/lib/screen/use-api";

import { number } from "./panel-styles";
import { Section } from "./record-bits";

/**
 * How a creature spawns on each map: its spots that come back and the time
 * between spawns. Only what the game's files say (packages/game-data
 * spawn-rules.ts); a creature without such a spot has no section.
 */

const FIRST_PLACES = 4;

const answers: ApiStore<SpawnArea[]> = new Map();

const readAreas = (body: unknown): SpawnArea[] =>
	(body as { areas?: SpawnArea[] }).areas ?? [];

interface TimedPlace {
	area: SpawnArea;
	rules: SpawnRules;
}

/**
 * The places with a spawn timer, the open map first. Rifts that share a name
 * are versions of one rift: the busiest, or the open one, stands for them.
 */
export function timedPlaces(
	areas: readonly SpawnArea[],
	open?: string
): TimedPlace[] {
	const places = new Map<string, TimedPlace>();
	for (const area of areas) {
		const { rules } = area;
		if (!rules) {
			continue;
		}
		const key = `${area.kind}:${area.kind === "rift" ? area.name : area.slug}`;
		const known = places.get(key);
		if (
			!known ||
			mapParam(area) === open ||
			(mapParam(known.area) !== open && rules.spots > known.rules.spots)
		) {
			places.set(key, { area, rules });
		}
	}
	const rank = ({ area }: TimedPlace) => (mapParam(area) === open ? 0 : 1);
	return [...places.values()].sort((a, b) => rank(a) - rank(b));
}

const spotsLabel = ({ ambush, spots }: SpawnRules): string => {
	const count = `${number.format(spots)} ${spots === 1 ? "spot" : "spots"}`;
	if (ambush === 0) {
		return count;
	}
	return ambush === spots
		? `${count}, ambush`
		: `${count}, ${number.format(ambush)} ambush`;
};

export function SpawnTimes({
	entity,
	stage,
}: {
	entity: EntityDetail;
	stage: Stage;
}) {
	const [all, setAll] = useState(false);
	const { value } = useApiValue(
		answers,
		`/api/spawns/${entity.kind}/${entity.slug}`,
		readAreas
	);
	const places = timedPlaces(value ?? [], stage.param);
	if (places.length === 0) {
		return null;
	}
	const shown = all ? places : places.slice(0, FIRST_PLACES);
	return (
		<Section title="How it spawns">
			<dl className="overflow-hidden rounded-xl">
				{shown.map(({ area, rules }) => (
					<div
						className="flex items-center justify-between gap-4 px-3 py-2 odd:bg-muted even:bg-muted/45"
						key={`${area.kind}:${area.slug}`}
					>
						<dt className="min-w-0 font-semibold text-foreground text-sm">
							<span className="block truncate">{area.name}</span>
							<span className="block font-label font-medium text-muted-foreground text-xs">
								{[placeTag(area), spotsLabel(rules)].filter(Boolean).join(", ")}
							</span>
						</dt>
						<dd className="shrink-0 font-bold font-label text-foreground text-sm tabular-nums">
							{spawnEvery(rules)}
						</dd>
					</div>
				))}
			</dl>
			{places.length > FIRST_PLACES ? (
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
