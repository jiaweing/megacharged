import type { ResolvedRef } from "@mocodb/game-data/entity";
import type { MapZone } from "@mocodb/game-data/zone";

import { fact, refId, type Sorted, toFacts } from "./marker-sort";
import {
	type Fact,
	type StageMarker,
	type StageZone,
	ZONE_CATEGORY,
	type ZoneCategory,
} from "./model";

/**
 * Zones of an area record (`data.map.zones`) as the map draws them: a shape
 * for the zone layer, and a marker that carries the zone's name, group and
 * card lines through the same filters, legend, search and card as the pins.
 */

/** Singular names of the zone categories, for the card and the legend. */
export const zoneNames = (chaosFog: string): Record<ZoneCategory, string> => ({
	fogArea: `${chaosFog} area`,
	questArea: "Quest area",
	safeArea: "Safe area",
});

/** One zone, ready for the stage. */
export interface ZoneEntry {
	facts: Fact[];
	marker: Omit<StageMarker, "f" | "z">;
	shape: StageZone;
	sorted: Sorted;
}

const tiles = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

/** Card lines of a zone: its size, when the game opens it, then its own stats. */
function zoneFacts(
	zone: MapZone,
	labelOf: (id: string) => string | undefined
): Fact[] {
	const facts: Fact[] = [
		zone.circle
			? fact("Radius", `${tiles.format(zone.circle.radius)} tiles`)
			: fact("Area", `${tiles.format(zone.tiles)} tiles`),
	];
	const { rule } = zone;
	if (rule?.afterZone) {
		facts.push(fact("Opens after", labelOf(rule.afterZone) ?? rule.afterZone));
	}
	if (rule?.quest) {
		const { name, step } = rule.quest;
		facts.push(
			fact("Opens with quest", name ? `${name}, step ${step}` : `Step ${step}`)
		);
	}
	if (rule?.hidden) {
		facts.push(fact("Before it opens", "Hidden"));
	}
	facts.push(...toFacts(zone.stats));
	if (rule?.message) {
		facts.push({ label: "While shut", value: rule.message, wide: true });
	}
	return facts;
}

const shapeOf = (zone: MapZone): StageZone => ({
	circle: zone.circle
		? { r: zone.circle.radius, x: zone.circle.x, y: zone.circle.y }
		: undefined,
	kind: zone.kind,
	rings: zone.rings,
	room: zone.room,
});

/**
 * The zones of one map. A zone that names a record (the questline of a quest
 * area) is grouped by that record and links to it; the others are grouped by
 * their name, as the pins of their kind are.
 */
export function zoneEntries(
	zones: readonly MapZone[],
	links: Record<string, ResolvedRef>
): ZoneEntry[] {
	const labels = new Map(zones.map((zone) => [zone.id, zone.label]));
	return zones.map((zone) => {
		const cat = ZONE_CATEGORY[zone.kind];
		const ref = zone.ref ? links[refId(zone.ref)] : undefined;
		const group = ref ? `${cat}:${refId(ref)}` : `${cat}:${zone.label}`;
		return {
			facts: zoneFacts(zone, (id) => labels.get(id)),
			marker: {
				cat,
				g: group,
				id: zone.id,
				label: zone.label,
				x: zone.center.x,
				y: zone.center.y,
			},
			shape: shapeOf(zone),
			// Each zone category is its own row of the type table.
			sorted: { cat, group, label: zone.label, ref, type: cat },
		};
	});
}

/** A zone's shape moved and scaled onto a story map, like its area's markers. */
export function placeZone(
	zone: StageZone,
	ox: number,
	oy: number,
	sx: number,
	sy: number
): StageZone {
	return {
		circle: zone.circle
			? {
					r: (zone.circle.r * (sx + sy)) / 2,
					x: ox + zone.circle.x * sx,
					y: oy + zone.circle.y * sy,
				}
			: undefined,
		kind: zone.kind,
		rings: zone.rings.map((ring) =>
			ring.map((value, i) => (i % 2 === 0 ? ox + value * sx : oy + value * sy))
		),
		room: zone.room * Math.min(sx, sy),
	};
}
