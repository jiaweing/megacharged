import type { CosmeticWay, EntitySummary } from "@mocodb/game-data/api";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { type ShelfSort, statNumber } from "@mocodb/game-data/stats/registry";

import {
	byName,
	type ListField,
	type ListSort,
	type ListSpec,
} from "./list-view";

/**
 * What each Browse list is searched, filtered and sorted by: only what the
 * game's data says of its records (ListFacts, packages/game-data api.ts, and
 * the stats of the entry). A kind the data says none of this for has the
 * search and its sorts.
 */

type Field = ListField<EntitySummary>;
type Sort = ListSort<EntitySummary>;

/** The sort by a kind's lead stat, "Most damage" and so on. */
export const STAT_SORT = "stat";

/** The game's rarities, the rarest first. */
const RARITIES = ["Legendary", "Epic", "Rare", "Common", "Basic"];

const rarityRank = (rarity: string | undefined): number => {
	const rank = RARITIES.indexOf(rarity ?? "");
	return rank < 0 ? RARITIES.length : rank;
};

const WAYS: Record<CosmeticWay, string> = {
	sprintFree: "Sprint reward, free",
	sprintPremium: "Sprint reward, Premium Style Pass",
	starter: "Starter outfit",
	storyQuest: "Story quest reward",
};

const one = (value: string | undefined): string[] => (value ? [value] : []);

const statOf =
	(source: string) =>
	({ stats }: Partial<EntitySummary>): string[] => {
		const value = stats?.find((stat) => stat.source === source)?.value;
		return typeof value === "string" || typeof value === "number"
			? [String(value)]
			: [];
	};

const RARITY: Field = {
	id: "rarity",
	label: "Rarity",
	rank: rarityRank,
	valuesOf: (item) => one(item.rarity),
};
const COLLECTION: Field = {
	id: "collection",
	label: "Collection",
	valuesOf: (item) => one(item.collection),
};
const SOURCE: Field = {
	id: "source",
	label: "How to get it",
	nameOf: (way) => WAYS[way as CosmeticWay] ?? way,
	valuesOf: (item) => item.sources ?? [],
};
const WEAPON: Field = {
	id: "weapon",
	label: "Weapon",
	valuesOf: (item) => one(item.weapon),
};
const GOLDEN: Field = {
	flag: true,
	id: "golden",
	label: "Golden",
	nameOf: () => "Golden only",
	valuesOf: (item) => (item.golden ? ["yes"] : []),
};
const WORLD: Field = {
	id: "world",
	label: "World",
	valuesOf: (item) => item.worlds ?? [],
};
const HUNTERS: Field = {
	id: "hunters",
	label: "Hunters per match",
	rank: Number,
	valuesOf: statOf("battle_scenes.PlayerCount"),
};
const MATERIAL_RARITY: Field = {
	...RARITY,
	valuesOf: statOf("resources.Rarity"),
};

const COSMETIC: readonly Field[] = [RARITY, SOURCE, COLLECTION];
const PLACE: readonly Field[] = [WORLD, HUNTERS];

const FIELDS: Partial<Record<EntityKind, readonly Field[]>> = {
	area: PLACE,
	boss: [WORLD],
	dojo: PLACE,
	emote: COSMETIC,
	event: [WORLD],
	friendly: [WORLD],
	material: [MATERIAL_RARITY],
	monster: [WORLD],
	outfit: COSMETIC,
	ride: COSMETIC,
	rift: PLACE,
	title: COSMETIC,
	weaponSkin: [WEAPON, RARITY, GOLDEN, SOURCE, COLLECTION],
};

/** By a text the record may lack: those without it come last. */
const byText =
	(read: (item: EntitySummary) => string | undefined) =>
	(a: EntitySummary, b: EntitySummary): number => {
		const [left, right] = [read(a), read(b)];
		if (left && right) {
			return byName(left, right);
		}
		return Number(!left) - Number(!right);
	};

const NAME_SORT: Sort = { id: "name", label: "A to Z" };
const RARITY_SORT: Sort = {
	compare: (a, b) => rarityRank(a.rarity) - rarityRank(b.rarity),
	id: "rarity",
	label: "Rarity",
};
const COLLECTION_SORT: Sort = {
	compare: byText((item) => item.collection),
	id: "collection",
	label: "Collection",
};
const WEAPON_SORT: Sort = {
	compare: byText((item) => item.weapon),
	id: "weapon",
	label: "Weapon",
};

const SORTS: Partial<Record<EntityKind, readonly Sort[]>> = {
	emote: [NAME_SORT, RARITY_SORT, COLLECTION_SORT],
	outfit: [NAME_SORT, RARITY_SORT, COLLECTION_SORT],
	ride: [NAME_SORT, RARITY_SORT, COLLECTION_SORT],
	title: [NAME_SORT, COLLECTION_SORT],
	weaponSkin: [NAME_SORT, WEAPON_SORT, RARITY_SORT],
};

const statSort = ({ label, source }: ShelfSort): Sort => ({
	compare: (a, b) => {
		const [left, right] = [
			statNumber(a.stats, source),
			statNumber(b.stats, source),
		];
		// Two records without the stat are equal; infinities have no difference.
		return left === right ? 0 : right - left;
	},
	id: STAT_SORT,
	label,
});

const textOf = (item: EntitySummary): string =>
	[item.name, item.variant, item.collection, item.weapon]
		.filter(Boolean)
		.join(" ");

/** The names a kind's filters have in the address. */
export const kindFields = (kind: EntityKind): string[] =>
	(FIELDS[kind] ?? []).map((field) => field.id);

/** How a kind's list is searched, filtered and sorted; `stat` is its lead stat, when it sorts by one. */
export const kindSpec = (
	kind: EntityKind,
	stat?: ShelfSort
): ListSpec<EntitySummary> => ({
	fields: FIELDS[kind] ?? [],
	sorts: [...(SORTS[kind] ?? [NAME_SORT]), ...(stat ? [statSort(stat)] : [])],
	textOf,
});
