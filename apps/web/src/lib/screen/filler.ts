import type { Stat } from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";
import {
	type ShelfSort,
	type ShownStat,
	STAT_RULES,
	shelfSort,
	showStats,
} from "@mocodb/game-data/stats/registry";

/**
 * Stand-in words and numbers for the loading shapes
 * (components/loading-shape.tsx). They only set how much room a line takes:
 * nobody sees them and no screen reader reads them, so they are no game data
 * and say nothing about the game.
 */

/** What the picture on top of a record holds. */
export type Hero = "cover" | "icon" | "model";

interface Look {
	/** The facts a skin lists, by their labels. */
	facts?: readonly string[];
	hero?: Hero;
	/** The column whose words take the most lines on a card, when the first one's take fewer. */
	lead?: string;
	/** How many numbers most records of the kind show. */
	numbers: number;
	/** Every name fits one line of a card. */
	short?: true;
	/** The list can be sorted by its lead number ("Most damage"). */
	sorted?: true;
	/** The cards carry a label under the name, such as a skin's finish. */
	tag?: true;
	/** The number on a card, when the kind's own are much longer or shorter than 100. */
	value?: number;
}

/** Takes two lines of a card, as "100,000 base health" does. */
const LONG_VALUE = 100_000;

const SKIN_FACTS = ["Rarity", "Collection"] as const;

/** What the records of each kind mostly look like. */
export const KIND_LOOK: Record<EntityKind, Look> = {
	area: { hero: "cover", numbers: 2, sorted: true, tag: true, value: 10 },
	boss: { hero: "model", numbers: 2, sorted: true, value: LONG_VALUE },
	campaign: { numbers: 1 },
	dojo: { numbers: 0, tag: true },
	emote: { facts: ["Type", ...SKIN_FACTS], hero: "icon", numbers: 0 },
	event: { hero: "model", numbers: 1, value: LONG_VALUE },
	friendly: { hero: "model", numbers: 2, sorted: true, value: LONG_VALUE },
	gadget: { hero: "model", numbers: 2, sorted: true },
	landmark: { hero: "cover", numbers: 0 },
	material: { hero: "icon", numbers: 2 },
	monster: { hero: "model", numbers: 2, sorted: true, value: LONG_VALUE },
	mutation: {
		facts: ["Weapon", "Changes", "Weapon level", "Chaos Energy"],
		hero: "icon",
		numbers: 0,
	},
	outfit: { facts: SKIN_FACTS, hero: "model", numbers: 0, tag: true },
	passive: { hero: "icon", lead: "gear.AoeDamagePerHalfSecond", numbers: 2 },
	questline: { numbers: 1, sorted: true },
	ride: { facts: SKIN_FACTS, hero: "model", numbers: 0, tag: true },
	rift: { hero: "cover", numbers: 3, sorted: true, tag: true },
	storyQuest: { numbers: 0, tag: true },
	title: { facts: SKIN_FACTS, numbers: 0 },
	upgradeCore: { hero: "icon", numbers: 1, value: LONG_VALUE },
	weapon: { hero: "model", numbers: 3, sorted: true },
	weaponSkin: {
		facts: [...SKIN_FACTS, "Golden"],
		hero: "model",
		numbers: 0,
		tag: true,
	},
	world: { hero: "icon", numbers: 0, short: true },
};

/** Names about as long as the records' own: the first card takes two lines. */
const NAMES = ["A longer stand in name", "Stand in name", "Some name"] as const;

export const fillerName = (kind: EntityKind, index: number): string =>
	KIND_LOOK[kind].short
		? "Stand in"
		: (NAMES[index % NAMES.length] ?? NAMES[0]);

const FILLER_VALUE = 100;

/** A value for every stat a kind of record can show at its own place. */
export const fillerStats = (
	kind: EntityKind,
	value: number = FILLER_VALUE
): Stat[] =>
	STAT_RULES.flatMap((rule) =>
		rule.keep && rule.kinds.includes(kind) && !rule.wholeItem
			? [{ label: rule.label, source: rule.source, value }]
			: []
	);

/** The first `amount` numbers a record of the kind leads with, under their real labels. */
export const fillerNumbers = (kind: EntityKind, amount: number): ShownStat[] =>
	showStats(kind, fillerStats(kind)).slice(0, amount);

/** The number of a card on its way, as long as the kind's own. */
export const fillerCardStats = (kind: EntityKind): Stat[] => {
	const { lead, numbers, value } = KIND_LOOK[kind];
	if (numbers === 0) {
		return [];
	}
	const stats = fillerStats(kind, value);
	return lead ? stats.filter((stat) => stat.source === lead) : stats;
};

/** The sort by number the list will have once it is here, for its controls. */
export const fillerSort = (kind: EntityKind): ShelfSort | undefined =>
	KIND_LOOK[kind].sorted
		? shelfSort(kind, [{ stats: fillerStats(kind) }])
		: undefined;
