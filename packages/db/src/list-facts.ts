import type { CosmeticWay, ListFacts } from "@mocodb/game-data/api";
import type { CosmeticSource, EntityRef } from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { refId } from "@mocodb/game-data/public-view";

import { GameEntityModel } from "./models/game.model";

/**
 * What the lists are filtered and sorted by, read from each record's `data`:
 * the rarity, collection and ways to get a cosmetic, and the worlds a place
 * lies in or a creature spawns in. Only what the game's files say; a record
 * they say nothing about carries no field, so the answers stay small.
 */

/** Projection of what `listFacts` reads, on top of the list's own fields. */
export const FACT_FIELDS = {
	"data.collection": 1,
	"data.golden": 1,
	"data.rarity": 1,
	"data.sources.track": 1,
	"data.sources.type": 1,
	"data.spawns.area": 1,
	"data.weaponName": 1,
	"data.worldType": 1,
} as const;

/** Kinds with a rarity, a collection and ways to get them. */
const COSMETICS: ReadonlySet<EntityKind> = new Set<EntityKind>([
	"emote",
	"outfit",
	"ride",
	"title",
	"weaponSkin",
]);

/** Kinds that lie in one world. */
const PLACE_KINDS: readonly EntityKind[] = ["area", "rift", "dojo"];

/** Kinds whose places are on maps. */
const SPAWNING: ReadonlySet<EntityKind> = new Set<EntityKind>([
	"boss",
	"event",
	"friendly",
	"monster",
]);

interface FactData {
	collection?: string;
	golden?: boolean;
	rarity?: string;
	sources?: Pick<CosmeticSource, "type">[];
	spawns?: { area?: EntityRef }[];
	weaponName?: string;
	worldType?: string;
}

const wayOf = (source: { track?: string; type: string }): CosmeticWay => {
	if (source.type === "sprint") {
		return source.track === "premium" ? "sprintPremium" : "sprintFree";
	}
	return source.type === "starter" ? "starter" : "storyQuest";
};

/** Released world names by world key, and the released places in each. */
export interface WorldIndex {
	/** World name of a place, by "kind:key". */
	places: ReadonlyMap<string, string>;
	/** World name by key. */
	worlds: ReadonlyMap<string, string>;
}

const NO_WORLDS: WorldIndex = { places: new Map(), worlds: new Map() };

/** The world index a list of this kind needs; an empty one for the kinds that have no world. */
export async function worldIndex(
	kind: EntityKind,
	gameVersion: string
): Promise<WorldIndex> {
	const spawning = SPAWNING.has(kind);
	if (!(spawning || PLACE_KINDS.includes(kind))) {
		return NO_WORLDS;
	}
	const released = { gameVersion, released: true } as const;
	const [worldDocs, placeDocs] = await Promise.all([
		GameEntityModel.find(
			{ ...released, kind: "world" },
			{ key: 1, name: 1 }
		).lean(),
		spawning
			? GameEntityModel.find(
					{ ...released, kind: { $in: [...PLACE_KINDS] } },
					{ "data.worldType": 1, key: 1, kind: 1 }
				).lean()
			: [],
	]);
	const worlds = new Map(worldDocs.map((doc) => [doc.key, doc.name]));
	const places = new Map<string, string>();
	for (const doc of placeDocs) {
		const world = worlds.get(
			(doc.data as FactData | undefined)?.worldType ?? ""
		);
		if (world) {
			places.set(refId(doc.kind, doc.key), world);
		}
	}
	return { places, worlds };
}

const cosmeticFacts = (kind: EntityKind, data: FactData): ListFacts => {
	const ways = [...new Set((data.sources ?? []).map(wayOf))];
	return {
		...(data.collection ? { collection: data.collection } : {}),
		...(data.rarity ? { rarity: data.rarity } : {}),
		...(ways.length > 0 ? { sources: ways } : {}),
		...(kind === "weaponSkin" && data.weaponName
			? { weapon: data.weaponName }
			: {}),
		...(kind === "weaponSkin" && data.golden ? { golden: true as const } : {}),
	};
};

/** What one record's list entry is filtered by. */
export function listFacts(
	kind: EntityKind,
	stored: unknown,
	{ places, worlds }: WorldIndex
): ListFacts {
	const data = (stored ?? {}) as FactData;
	if (COSMETICS.has(kind)) {
		return cosmeticFacts(kind, data);
	}
	const names = SPAWNING.has(kind)
		? (data.spawns ?? []).map(({ area }) =>
				area ? places.get(refId(area.kind, area.key)) : undefined
			)
		: [worlds.get(data.worldType ?? "")];
	const found = [
		...new Set(names.filter((name): name is string => Boolean(name))),
	].sort();
	return found.length > 0 ? { worlds: found } : {};
}
