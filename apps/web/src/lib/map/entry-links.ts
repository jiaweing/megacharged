import type { EntityDetail } from "@mocodb/game-data/api";
import type {
	AreaData,
	CreatureData,
	EntityRef,
	QuestlineData,
	SpawnSite,
} from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";
import {
	questPlaces,
	type StoryQuestData,
} from "@mocodb/game-data/story-quest";
import { type EntryLink as MarkerLink, mapHref } from "@/lib/map/model";

export const CREATURES: EntityKind[] = ["monster", "boss", "event"];
export const PLACES: EntityKind[] = ["area", "rift", "dojo"];
export const GEAR: EntityKind[] = [
	"weapon",
	"gadget",
	"passive",
	"upgradeCore",
];

export const refId = (ref: EntityRef) => `${ref.kind}:${ref.key}`;

export const toLinks = (entity: EntityDetail): Record<string, MarkerLink> => {
	const out: Record<string, MarkerLink> = {};
	for (const [id, ref] of Object.entries(entity.linked)) {
		out[id] = { kind: ref.kind, name: ref.name, slug: ref.slug };
	}
	for (const ref of entity.refs) {
		out[refId(ref)] = { kind: ref.kind, name: ref.name, slug: ref.slug };
	}
	return out;
};

/** The address value of a place on the map: areas by slug, rifts and dojos with a prefix. */
export const mapParam = (link: MarkerLink): string =>
	link.kind === "area" ? link.slug : `${link.kind}:${link.slug}`;

/** Where the "Show on map" button of an entry leads, when it is on a map at all. */
export function mapTarget(
	entity: EntityDetail,
	links: Record<string, MarkerLink>
): ReturnType<typeof mapHref> | undefined {
	const focus = `${entity.kind}:${entity.key}`;
	if (PLACES.includes(entity.kind)) {
		return (entity.data as AreaData).map
			? mapHref(mapParam(entity))
			: undefined;
	}
	if (CREATURES.includes(entity.kind)) {
		const [busiest] = groupSpawns((entity.data as CreatureData).spawns, links);
		return busiest ? mapHref(mapParam(busiest.link), focus) : undefined;
	}
	if (entity.kind === "questline") {
		const { area } = entity.data as QuestlineData;
		const link = area ? links[refId(area)] : undefined;
		return link ? mapHref(mapParam(link)) : undefined;
	}
	if (entity.kind === "storyQuest") {
		const { steps } = entity.data as StoryQuestData;
		const link = questPlaces(steps)
			.map((place) => links[refId(place.area)])
			.find(Boolean);
		return link ? mapHref(mapParam(link)) : undefined;
	}
}

export interface SpawnGroup {
	link: MarkerLink;
	ref: EntityRef;
	sites: SpawnSite[];
	total: number;
}

export function groupSpawns(
	spawns: SpawnSite[],
	links: Record<string, MarkerLink>
): SpawnGroup[] {
	const groups = new Map<string, SpawnGroup>();
	for (const site of spawns) {
		const link = links[refId(site.area)];
		if (!link) {
			continue;
		}
		const id = refId(site.area);
		const group = groups.get(id) ?? {
			link,
			ref: site.area,
			sites: [],
			total: 0,
		};
		group.sites.push(site);
		group.total += site.placements;
		groups.set(id, group);
	}
	return [...groups.values()].sort((a, b) => b.total - a.total);
}
