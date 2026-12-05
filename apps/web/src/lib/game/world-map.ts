import type { EntityDetail } from "@mocodb/game-data/api";
import {
	type AreaData,
	type EntityRef,
	MARKER_LAYERS,
	type MarkerLayer,
} from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";

import type { MarkerLink } from "@/components/game/map-view";
import { entityHref } from "@/lib/kind-style";

import { entityLinks, refId, resolveRefs } from "./links";

/**
 * Pure logic of the world map page (/map/[world]): which areas, rifts and dojos a
 * world holds, and what spawns where across all of its areas. No fetching here,
 * so it is tested on its own.
 */

export type LayerCounts = Record<MarkerLayer, number>;

/** Kinds that get their own "who lives in this world" list. */
export const RESIDENT_KINDS = ["boss", "monster"] as const;
export type ResidentKind = (typeof RESIDENT_KINDS)[number];

export interface WorldPlaces {
	areas: MarkerLink[];
	dojos: MarkerLink[];
	rifts: MarkerLink[];
}

/** One place a boss or monster spawns in, with a marker to open the map at. */
export interface Visit {
	count: number;
	/** What tells the area apart when another area of the world has the same name. */
	hint?: string;
	markerId: string;
	place: MarkerLink;
}

export interface Resident {
	/** The slug when another boss or monster of the world has the same name. */
	hint?: string;
	link: MarkerLink;
	total: number;
	visits: Visit[];
}

export interface WorldArea {
	/** Distinct bosses on this area's map, most markers first. */
	bosses: MarkerLink[];
	counts: LayerCounts;
	/**
	 * Set when another area of the world has the same name, to tell them
	 * apart: the game data's variant ("Campaign 1"), or the slug without one.
	 */
	hint?: string;
	link: MarkerLink;
	/** Layout image path, when the API sent the area and it has a released map. */
	mapImageUrl?: string;
	/** The API's variant of the area, when it has one. */
	variant?: string;
}

export interface WorldSummary {
	areas: WorldArea[];
	/** Layer names from the game's map legend, when any area has a map. */
	legend?: Record<MarkerLayer, string>;
	residents: Record<ResidentKind, Resident[]>;
	totals: LayerCounts;
}

export const emptyCounts = (): LayerCounts =>
	Object.fromEntries(MARKER_LAYERS.map((layer) => [layer, 0])) as LayerCounts;

const isResidentKind = (kind: EntityKind): kind is ResidentKind =>
	(RESIDENT_KINDS as readonly EntityKind[]).includes(kind);

const byTotalThenName = (a: Resident, b: Resident) =>
	b.total - a.total || a.link.name.localeCompare(b.link.name);

/**
 * Sets `hint` on every item whose name another item in the list shares: the
 * variants of the game data when the group has any (an item without one is
 * the plain record and needs no hint), else each item's slug.
 */
function hintRepeatedNames<T extends { hint?: string; variant?: string }>(
	items: T[],
	linkOf: (item: T) => MarkerLink
): void {
	const groups = new Map<string, T[]>();
	for (const item of items) {
		const { name } = linkOf(item);
		groups.set(name, [...(groups.get(name) ?? []), item]);
	}
	for (const group of groups.values()) {
		if (group.length < 2) {
			continue;
		}
		const hasVariants = group.some((item) => item.variant !== undefined);
		for (const item of group) {
			item.hint = hasVariants ? item.variant : linkOf(item).slug;
		}
	}
}

/** The released areas, rifts and dojos of a world, in the game's order. */
export function worldPlaces(world: EntityDetail): WorldPlaces {
	const refs = (world.data as { areas?: EntityRef[] }).areas ?? [];
	const places = resolveRefs(refs, entityLinks(world));
	return {
		areas: places.filter((place) => place.kind === "area"),
		dojos: places.filter((place) => place.kind === "dojo"),
		rifts: places.filter((place) => place.kind === "rift"),
	};
}

const PLACE_WORDS = [
	["areas", "area", "areas"],
	["rifts", "rift", "rifts"],
	["dojos", "dojo", "dojos"],
] as const;

/** "15 areas, 135 rifts and 5 dojos", with the kinds a world does not have left out. */
export function placeCounts(places: WorldPlaces): string {
	const parts = PLACE_WORDS.flatMap(([key, one, many]) => {
		const count = places[key].length;
		return count > 0 ? [`${count} ${count === 1 ? one : many}`] : [];
	});
	if (parts.length === 0) {
		return "No released places yet";
	}
	return parts.length === 1
		? (parts[0] as string)
		: `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

type ResidentDraft = Resident & { byPlace: Map<string, Visit> };

function addVisit(
	drafts: Map<string, ResidentDraft>,
	link: MarkerLink,
	place: MarkerLink,
	markerId: string
): void {
	const id = `${link.kind}:${link.slug}`;
	const draft = drafts.get(id) ?? {
		byPlace: new Map<string, Visit>(),
		link,
		total: 0,
		visits: [],
	};
	draft.total += 1;
	const visit = draft.byPlace.get(place.slug) ?? { count: 0, markerId, place };
	visit.count += 1;
	draft.byPlace.set(place.slug, visit);
	drafts.set(id, draft);
}

function summariseArea(
	link: MarkerLink,
	detail: EntityDetail | null | undefined,
	drafts: Map<string, ResidentDraft>
): { area: WorldArea; legend?: Record<MarkerLayer, string> } {
	const counts = emptyCounts();
	const map = detail ? (detail.data as AreaData).map : undefined;
	if (!(detail && map)) {
		return { area: { bosses: [], counts, link } };
	}
	const links = entityLinks(detail);
	const bossMarkers = new Map<string, { link: MarkerLink; n: number }>();
	for (const marker of map.markers) {
		counts[marker.layer] += 1;
		const target = marker.ref ? links[refId(marker.ref)] : undefined;
		if (!(target && isResidentKind(target.kind))) {
			continue;
		}
		addVisit(drafts, target, link, marker.id);
		if (target.kind === "boss") {
			const entry = bossMarkers.get(target.slug) ?? { link: target, n: 0 };
			entry.n += 1;
			bossMarkers.set(target.slug, entry);
		}
	}
	const bosses = [...bossMarkers.values()]
		.sort((a, b) => b.n - a.n || a.link.name.localeCompare(b.link.name))
		.map((entry) => entry.link);
	return {
		area: {
			bosses,
			counts,
			link,
			mapImageUrl: detail.mapImageUrl,
			variant: detail.variant,
		},
		legend: map.legend,
	};
}

/**
 * Sums up the maps of a world's areas: marker counts per area and in total,
 * and for every boss and monster the areas it spawns in. `detail` is the area
 * as the API sent it; undefined or null when it could not be loaded.
 */
export function summariseWorld(
	areas: readonly {
		link: MarkerLink;
		detail: EntityDetail | null | undefined;
	}[]
): WorldSummary {
	const drafts = new Map<string, ResidentDraft>();
	const totals = emptyCounts();
	const summary: WorldSummary = {
		areas: [],
		residents: { boss: [], monster: [] },
		totals,
	};
	for (const { link, detail } of areas) {
		const { area, legend } = summariseArea(link, detail, drafts);
		for (const layer of MARKER_LAYERS) {
			totals[layer] += area.counts[layer];
		}
		summary.legend ??= legend;
		summary.areas.push(area);
	}
	hintRepeatedNames(summary.areas, (area) => area.link);
	const areaHints = new Map(
		summary.areas.map((area) => [area.link.slug, area.hint])
	);
	for (const { byPlace, ...resident } of drafts.values()) {
		const visits = [...byPlace.values()]
			.map((visit) => ({ ...visit, hint: areaHints.get(visit.place.slug) }))
			.sort(
				(a, b) => b.count - a.count || a.place.name.localeCompare(b.place.name)
			);
		const kind = resident.link.kind as ResidentKind;
		summary.residents[kind].push({ ...resident, visits });
	}
	for (const kind of RESIDENT_KINDS) {
		summary.residents[kind].sort(byTotalThenName);
		hintRepeatedNames(summary.residents[kind], (resident) => resident.link);
	}
	return summary;
}

/** Link to an area's map with one marker selected, as the area page reads it. */
export const visitHref = (visit: Visit) =>
	`${entityHref(visit.place.kind, visit.place.slug)}?marker=${encodeURIComponent(visit.markerId)}` as const;
