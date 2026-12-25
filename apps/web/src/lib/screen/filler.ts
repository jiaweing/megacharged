import type { Stat } from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";
import {
	type ShownStat,
	STAT_RULES,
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
	hero?: Hero;
	/** How many numbers most records of the kind show. */
	numbers: number;
	/** Every name fits one line of a card. */
	short?: true;
	/** The cards carry a label under the name, such as a skin's finish. */
	tag?: true;
}

/** What the records of each kind mostly look like. */
export const KIND_LOOK: Record<EntityKind, Look> = {
	area: { hero: "cover", numbers: 2 },
	boss: { hero: "model", numbers: 5 },
	campaign: { numbers: 1 },
	dojo: { numbers: 3 },
	event: { hero: "model", numbers: 2 },
	friendly: { hero: "model", numbers: 2 },
	gadget: { hero: "model", numbers: 5 },
	material: { hero: "icon", numbers: 2 },
	monster: { hero: "model", numbers: 5 },
	outfit: { hero: "model", numbers: 0, tag: true },
	passive: { hero: "icon", numbers: 3 },
	questline: { numbers: 1 },
	ride: { hero: "model", numbers: 0, tag: true },
	rift: { hero: "cover", numbers: 3, tag: true },
	storyQuest: { numbers: 2 },
	upgradeCore: { hero: "icon", numbers: 2 },
	weapon: { hero: "model", numbers: 4, short: true },
	weaponSkin: { hero: "model", numbers: 0, tag: true },
	world: { hero: "icon", numbers: 0, short: true },
};

/** Names about as long as the records' own: one of the first cards takes two lines. */
const NAMES = ["Stand in name", "A longer stand in name", "Some name"] as const;

export const fillerName = (kind: EntityKind, index: number): string =>
	KIND_LOOK[kind].short
		? "Stand in"
		: (NAMES[index % NAMES.length] ?? NAMES[0]);

const FILLER_VALUE = 100;

/** A value for every stat a kind of record can show at its own place. */
export const fillerStats = (kind: EntityKind): Stat[] =>
	STAT_RULES.flatMap((rule) =>
		rule.keep && rule.kinds.includes(kind) && !rule.wholeItem
			? [{ label: rule.label, source: rule.source, value: FILLER_VALUE }]
			: []
	);

/** The first `amount` numbers a record of the kind leads with, under their real labels. */
export const fillerNumbers = (kind: EntityKind, amount: number): ShownStat[] =>
	showStats(kind, fillerStats(kind)).slice(0, amount);
