import type { AreaData, ResolvedRef } from "@mocodb/game-data/entity";

import { factSheets } from "./fact-sheets";
import {
	groupIdFor,
	type Sorted,
	sortMarker,
	toFacts,
	toGroup,
} from "./marker-sort";
import type {
	Category,
	Fact,
	Glyph,
	StageGroup,
	StageMarker,
	StageZone,
} from "./model";
import { zoneEntries } from "./stage-zones";

/**
 * The markers, groups, card sheets and zones of one map, from its record's
 * `data.map`. Pure, so the map and its legend can be checked without the API
 * (legend.test.ts): every marker goes through sortMarker and the type table,
 * and every group is built by toGroup, the one place a picture is chosen.
 */
export interface BuiltStage {
	facts: Fact[][];
	groups: StageGroup[];
	markers: StageMarker[];
	/** Pins per category on a spot an earlier pin of the category already holds (Stage.shared). */
	shared: Partial<Record<Category, number>>;
	unplaced: StageGroup[];
	zones: StageZone[];
}

type AreaMap = NonNullable<AreaData["map"]>;

const byCountThenName = (a: StageGroup, b: StageGroup): number =>
	b.count - a.count || a.name.localeCompare(b.name);

export function buildStage(
	map: Pick<AreaMap, "markers" | "zones">,
	links: Record<string, ResolvedRef>,
	/** The game's map signs by name (lib/map/glyphs.ts). */
	signs: ReadonlyMap<string, Glyph>,
	/** The own game icon of a record, at pin size. */
	iconOf: (ref: ResolvedRef | undefined) => string | undefined
): BuiltStage {
	const markers: StageMarker[] = [];
	const groups = new Map<string, StageGroup>();
	const unplaced = new Map<string, StageGroup>();
	/** Counts the marker in its group, opening the group on its first marker; returns the group id. */
	const tally = (into: Map<string, StageGroup>, found: Sorted): string => {
		const id = groupIdFor(found.group, found.type, (known) => into.get(known));
		const group = into.get(id);
		if (group) {
			group.count += 1;
		} else {
			const sorted = { ...found, group: id };
			into.set(id, toGroup(sorted, signs, iconOf(sorted.ref)));
		}
		return id;
	};
	const { sheetOf, sheets } = factSheets();
	/** Unplaced groups with something that is not a random event. */
	const fixed = new Set<string>();
	const spots = new Set<string>();
	const shared: Partial<Record<Category, number>> = {};
	for (const marker of map.markers) {
		const sorted = sortMarker(marker, links);
		if (!sorted) {
			continue;
		}
		// The data names it for this place and gives it no spot: no pin.
		if (marker.unplaced) {
			const id = tally(unplaced, sorted);
			if (!marker.randomEvent) {
				fixed.add(id);
			}
			continue;
		}
		// Creatures of one spawn zone are a pin each on one spot: the category counts the spot once.
		if (marker.spot) {
			const spot = `${sorted.cat}|${marker.spot}`;
			if (spots.has(spot)) {
				shared[sorted.cat] = (shared[sorted.cat] ?? 0) + 1;
			}
			spots.add(spot);
		}
		const b = marker.bounds;
		markers.push({
			bounds: b ? [b.minX, b.minY, b.maxX, b.maxY] : undefined,
			cat: sorted.cat,
			f: sheetOf(toFacts(marker.stats)),
			g: tally(groups, sorted),
			id: marker.id,
			label: sorted.label,
			x: marker.x,
			y: marker.y,
		});
	}
	// Zones go after the pins: the same marker list, so filters, search and the card treat them alike.
	const zones: StageZone[] = [];
	for (const entry of zoneEntries(map.zones ?? [], links)) {
		markers.push({
			...entry.marker,
			f: sheetOf(entry.facts),
			g: tally(groups, entry.sorted),
			z: zones.push(entry.shape) - 1,
		});
	}
	return {
		facts: sheets,
		groups: [...groups.values()].sort(byCountThenName),
		markers,
		shared,
		// What also has pins is already in the lists above.
		unplaced: [...unplaced.values()]
			.filter((group) => !groups.has(group.id))
			.map(
				(group): StageGroup =>
					fixed.has(group.id) ? group : { ...group, random: true }
			)
			.sort(byCountThenName),
		zones,
	};
}
