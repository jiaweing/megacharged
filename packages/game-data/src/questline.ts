import type { EntityRef, QuestlineData, QuestStep } from "./entity";
import type { QuestPlace } from "./story-quest";

/**
 * Questlines: the quest steps placed in the maps' quest scripts, grouped by
 * the questlines.csv name each step carries. The record stores this rich
 * form; GET /api/entities/questline gives the older, plain form built from it
 * by `legacyQuestline`, and GET /api/quests gives this form.
 */

/** Objective types the 14.4.0 quest scripts use. */
export const QUESTLINE_OBJECTIVE_TYPES = [
	"resource",
	"meet",
	"encounter",
	"talk",
	"unlock",
] as const;

/**
 * Objective type: one of QUESTLINE_OBJECTIVE_TYPES in 14.4.0. A type that a
 * later game version adds is handed out as the script writes it.
 */
export type QuestlineObjectiveType =
	| (typeof QUESTLINE_OBJECTIVE_TYPES)[number]
	| (string & Record<never, never>);

/** Reward types the 14.4.0 quest scripts use. */
export const QUESTLINE_REWARD_TYPES = [
	"xp",
	"resource",
	"skillUnlock",
	"mount",
	"universalEnergy",
	"cosmetic",
	"encounterUnlock",
	"weaponUnlock",
] as const;

/**
 * Reward type: one of QUESTLINE_REWARD_TYPES in 14.4.0. A type that a later
 * game version adds is handed out as the script writes it.
 */
export type QuestlineRewardType =
	| (typeof QUESTLINE_REWARD_TYPES)[number]
	| (string & Record<never, never>);

/** Reward types that the plain form of /api/entities/questline shows. */
const LEGACY_REWARD_TYPES: ReadonlySet<string> = new Set([
	"xp",
	"resource",
	"skillUnlock",
	"mount",
]);

/** One objective of a quest step. */
export interface QuestlineObjective {
	/** `amount` of a resource objective: how many to collect. */
	amount?: number;
	/**
	 * Id of the objective's marker on the map of the step's place, the same
	 * ids as `AreaMap.markers` (`p<index>` for a meet, talk or unlock prefab,
	 * `e<code>` for a Chaos Fog encounter), for `?marker=<id>`. Absent when
	 * that map has no such marker.
	 */
	markerId?: string;
	/**
	 * English name of the resource to collect, or of the character to meet
	 * when the game has a text for it (TID_QUEST_NPC_<NAME> or
	 * TID_VISITOR_<NAME>_SHORT for the pf_quest_<name> prefab).
	 */
	name?: string;
	/** The objective as one line, the same text the plain form gives. */
	text: string;
	type: QuestlineObjectiveType;
	/** Position in tiles from the top left corner of the map. */
	x?: number;
	y?: number;
}

/** The reward of a quest step. */
export interface QuestlineReward {
	/** XP, resource count or universal energy the step gives. */
	amount?: number;
	/** The gear or upgrade core record the reward is, when the import has one. */
	ref?: EntityRef;
	/** The reward as one line. */
	text: string;
	type: QuestlineRewardType;
}

/** One quest step of a map script. */
export interface QuestlineStep {
	/**
	 * Stable id of the step for deep links: the text key (TID) whose English
	 * text is `text`, with `-2`, `-3` and on added when the same key is used
	 * again in the questline. Stable across imports of one game version.
	 */
	key: string;
	objectives: QuestlineObjective[];
	/** The area, rift or dojo whose map script holds the step. */
	place?: QuestPlace;
	reward?: QuestlineReward;
	/** Journal text of the step, with <AMOUNT> and <RESOURCENAME> filled in. */
	text: string;
}

/** Data of a questline record (kind `questline`) as the import stores it. */
export interface QuestlineDetails {
	/** Every area, rift or dojo whose map holds a step, in step order. */
	areas: EntityRef[];
	/** Campaign of the first step place that belongs to one. */
	campaign?: EntityRef;
	/** Steps in map order, then script order (the order the maps list them). */
	steps: QuestlineStep[];
}

/** True for the stored rich form; versions imported before it hold QuestlineData. */
export const isQuestlineDetails = (
	data: QuestlineDetails | QuestlineData
): data is QuestlineDetails =>
	Array.isArray((data as Partial<QuestlineDetails>).areas);

const legacyStep = (step: QuestlineStep): QuestStep => ({
	objectives: step.objectives.map((objective) => objective.text),
	reward:
		step.reward && LEGACY_REWARD_TYPES.has(step.reward.type)
			? step.reward.text
			: undefined,
	text: step.text,
});

/**
 * The plain form of /api/entities/questline: `area` is the first released
 * area that holds a step, objectives and reward are one line each, and only
 * the reward types that form always had (xp, resource, skillUnlock, mount)
 * are shown. Data of a version imported before the rich form passes as is.
 */
export function legacyQuestline(
	data: QuestlineDetails | QuestlineData,
	released: (ref: EntityRef) => boolean
): QuestlineData {
	if (!isQuestlineDetails(data)) {
		return data;
	}
	return {
		area: data.areas.find(released),
		steps: data.steps.map(legacyStep),
	};
}
