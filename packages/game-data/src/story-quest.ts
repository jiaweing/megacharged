import type { CharacterLink, EntityRef } from "./entity";

/**
 * Story quests: the main quest chain of main_quests.csv, its steps
 * (main_quest_steps.csv) and the objectives of each step
 * (main_quest_step_quests.csv). Field names follow the game's column names;
 * a field is absent when the row leaves the cell empty.
 */

/**
 * A scene a quest row names, resolved to its record. A scene that is no
 * area, rift or dojo record (the PvP arenas, the social hub) gives no place.
 */
export interface QuestPlace {
	/**
	 * The area, rift or dojo record. The API drops the whole place when that
	 * record is not released; GET /api/quests gives its map pictures in `maps`.
	 */
	area: EntityRef;
	/** Campaign whose world file lists the area, when one does. */
	campaign?: EntityRef;
	/** Map scene of the area, the same name as its `data.scene`. */
	scene: string;
}

/** One row of main_quest_step_quests.csv: an objective of a step and its rewards. */
export interface StoryQuestObjective {
	/** Row name. */
	key: string;
	/** `QuestBossRequired`. */
	questBossRequired?: boolean;
	/** `QuestEventTypeCond`, the map event type to clear, for example Civilian. */
	questEventTypeCond?: string;
	/** `QuestGearCond`, the gear record the objective needs. */
	questGearCond?: EntityRef;
	/** `QuestGearLevelReq`. */
	questGearLevelReq?: number;
	/** `QuestGearTypeCond`. */
	questGearTypeCond?: string;
	/** `QuestLocCond`, where the objective takes the player. */
	questLocCond?: QuestPlace;
	/** `QuestMapReward`, the scene the objective unlocks. */
	questMapReward?: QuestPlace;
	/** `QuestMonsterCond`, the monster or boss to defeat. */
	questMonsterCond?: CharacterLink;
	/** `QuestSkinTokenReward`. */
	questSkinTokenReward?: number;
	/** `QuestTargetProgress`, how many times the objective must be done. */
	questTargetProgress?: number;
	/**
	 * `QuestType`, the objective type as a number. The game shows it with the
	 * TID_QUEST_DESC_<type> texts; the data has no column naming the type.
	 */
	questType?: number;
	/** `QuestVanityItemReward`, the cosmetic item id as the data stores it. */
	questVanityItemReward?: string;
	/** `QuestXpReward`. */
	questXpReward?: number;
	/** `QuestXpTopUpToPassReward`. */
	questXpTopUpToPassReward?: number;
	/** English text of the row's own TID, which replaces the objective text. */
	text?: string;
}

/** One enabled row of main_quest_steps.csv. Disabled steps are left out. */
export interface StoryQuestStep {
	/** `ChatCharacter`, the character who talks in the step. */
	chatCharacter?: CharacterLink;
	/** Row name. */
	key: string;
	/** The step's objectives, in table order. */
	quests: StoryQuestObjective[];
	/** `StepNumber`, the order of the step within its quest. */
	stepNumber?: number;
	/**
	 * English chat line of the step. No column links it: the game's text key
	 * is TID_ followed by the step name in capitals (TID_INTRO_1 for Intro_1).
	 * Plain lines, except the game's inline emoji tags (`<i:emoji_fire>`),
	 * which stay as the data writes them.
	 */
	text?: string;
	/** `UnlockDailyMissionsFor`, the area whose daily missions the step unlocks. */
	unlockDailyMissionsFor?: QuestPlace;
}

/** Data of a story quest record (kind `storyQuest`). */
export interface StoryQuestData {
	/** `AppearOrder`. */
	appearOrder?: number;
	/** Campaigns that the steps' places belong to, for the campaign map. */
	campaigns: EntityRef[];
	/** `MainQuestLine`. */
	mainQuestLine?: boolean;
	/** `MainQuestReq`, the story quest that must be finished first. */
	mainQuestReq?: EntityRef;
	/** `OrderNumber`. */
	orderNumber?: number;
	/** `Season`. */
	season?: number;
	/** Enabled steps by `StepNumber`, then table order. */
	steps: StoryQuestStep[];
	/** `Variation`. */
	variation?: number;
	/** `XpLevelReq`, the XP level the quest needs. */
	xpLevelReq?: number;
}

/**
 * Places a quest names, in step order: where its objectives take the player
 * (QuestLocCond), the scenes they unlock (QuestMapReward) and the areas whose
 * daily missions its steps unlock (UnlockDailyMissionsFor).
 */
export const questPlaces = (steps: StoryQuestStep[]): QuestPlace[] =>
	steps.flatMap((step) => [
		...step.quests.flatMap((quest) =>
			[quest.questLocCond, quest.questMapReward].filter(
				(place): place is QuestPlace => place !== undefined
			)
		),
		...(step.unlockDailyMissionsFor ? [step.unlockDailyMissionsFor] : []),
	]);
