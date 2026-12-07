import { amount } from "./format";
import { kept, type StatRule } from "./rule";

/**
 * Counts the importer makes itself, from the worlds json and the map scripts,
 * rather than columns it copies from a game table.
 */

/** How many areas a campaign joins (tools/extract/src/import/areas.ts). */
export const CAMPAIGN_RULES: StatRule[] = [
	kept("worlds.openAreas", ["campaign"], {
		format: amount,
		label: "Areas",
		reason: "How many areas the campaign map joins, from the worlds json.",
		sortLabel: "Most areas",
		unit: "areas",
	}),
];

/** How many steps a questline has (tools/extract/src/import/quests.ts). */
export const QUEST_RULES: StatRule[] = [
	kept("map script quests", ["questline"], {
		format: amount,
		label: "Steps",
		reason: "How many steps the questline has, from the map scripts.",
		sortLabel: "Most steps",
		unit: "steps",
	}),
];
