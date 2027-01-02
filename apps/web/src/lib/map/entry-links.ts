import type { EntityDetail } from "@mocodb/game-data/api";
import type {
	AreaData,
	CharacterVariant,
	CreatureData,
	EntityRef,
	LandmarkData,
	QuestlineData,
	SpawnSite,
} from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";
import {
	questPlaces,
	type StoryQuestData,
} from "@mocodb/game-data/story-quest";
import { type EntryLink as MarkerLink, mapHref } from "@/lib/map/model";

export const CREATURES: EntityKind[] = ["monster", "boss", "event", "friendly"];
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
	const { linked = {}, refs = [] } = entity as Partial<EntityDetail>;
	for (const [id, ref] of Object.entries(linked)) {
		out[id] = { kind: ref.kind, name: ref.name, slug: ref.slug };
	}
	for (const ref of refs) {
		out[refId(ref)] = { kind: ref.kind, name: ref.name, slug: ref.slug };
	}
	return out;
};

/**
 * The data of an entry as the API may really send it: any field can be
 * missing, whatever the type says.
 */
export const dataOf = <T>(entity: EntityDetail): Partial<T> =>
	((entity as Partial<EntityDetail>).data ?? {}) as Partial<T>;

/**
 * The creature data of an entry with both lists present. The API leaves a list
 * out when it has nothing to say: an event carries spawns but no variants. On
 * 5 Dec 2026 that took every event page down on the server.
 */
export const creatureOf = (entity: EntityDetail): CreatureData => {
	const { spawns = [], variants = [] } = dataOf<CreatureData>(entity);
	return {
		spawns,
		variants: variants.map((variant: Partial<CharacterVariant>) => ({
			character: variant.character ?? "",
			characterType: variant.characterType ?? "",
			stats: variant.stats ?? [],
		})),
	};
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
		const [busiest] = groupSpawns(creatureOf(entity).spawns, links);
		return busiest ? mapHref(mapParam(busiest.link), focus) : undefined;
	}
	if (entity.kind === "questline" || entity.kind === "landmark") {
		const { area } = dataOf<LandmarkData | QuestlineData>(entity);
		const link = area ? links[refId(area)] : undefined;
		return link ? mapHref(mapParam(link)) : undefined;
	}
	if (entity.kind === "storyQuest") {
		const { steps = [] } = dataOf<StoryQuestData>(entity);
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

/** One chip in a creature's place list: rifts that share a name (the game
 * ships a rift in several versions, such as "Dead End" eight times) merge
 * into one, shown by its busiest version. */
export interface PlaceChoice {
	/** The version the chip opens: the picked one, else the busiest. */
	group: SpawnGroup;
	/** Every version behind the chip, busiest first. */
	versions: SpawnGroup[];
}

const placeKey = (group: SpawnGroup) =>
	group.link.kind === "rift"
		? `rift:${group.link.name.trim().toLowerCase()}`
		: refId(group.ref);

export function mergePlaces(
	groups: SpawnGroup[],
	current?: SpawnGroup
): PlaceChoice[] {
	const places = new Map<string, PlaceChoice>();
	for (const group of groups) {
		const key = placeKey(group);
		const place = places.get(key);
		if (place) {
			place.versions.push(group);
		} else {
			places.set(key, { group, versions: [group] });
		}
	}
	for (const place of places.values()) {
		if (current && place.versions.includes(current)) {
			place.group = current;
		}
	}
	return [...places.values()];
}

const CAMPAIGN_COPY = /-campaign-\d+$/;

/** The small word in front of a place's name: rifts and dojos say so, and an area's
 * copy inside the campaign says "Campaign", since it shares the name of the
 * area itself ("Overgrown Ruins" twice otherwise). */
export function placeTag(link: MarkerLink): string | undefined {
	if (link.kind === "rift") {
		return "Rift";
	}
	if (link.kind === "dojo") {
		return "Dojo";
	}
	if (link.kind === "area" && CAMPAIGN_COPY.test(link.slug)) {
		return "Campaign";
	}
}
