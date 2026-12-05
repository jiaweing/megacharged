import { describe, expect, test } from "bun:test";

import type { StoryQuestData } from "@mocodb/game-data/story-quest";

import { buildImport } from "../src/import/build";
import type { DraftEntity } from "../src/import/entity-factory";
import { area, entry, rift, writeExtract } from "./import-fixtures";

/* Story quests from the main quest tables. A made-up game. */

const openArea = (scene: string) => ({
	code: 1,
	height: 8,
	map: scene.toLowerCase(),
	scene,
	width: 8,
	worldX: 0,
	worldY: 0,
});

const step = (
	name: string,
	mainQuest: string,
	stepNumber: number,
	row: Record<string, unknown> = {}
) =>
	entry(name, {
		ChatCharacter: "Visitor_Guide",
		MainQuest: mainQuest,
		StepNumber: stepNumber,
		...row,
	});

const built = buildImport(
	writeExtract({
		english: {
			TID_FIELD: "Field",
			TID_GRUB: "Grub",
			TID_GUIDE: "Guide (Head Hunter)",
			TID_HIDE_1: "Off for now",
			TID_MQ_FIRST: "First Steps",
			TID_MQ_LATER: "Later",
			TID_MQ_TWIN: "Twin",
			TID_OVERRIDE: "Defeat the <cff0000>GRUB</c>",
			TID_PIT: "Pit",
			TID_QUEST_DESC_1_SINGLE: "Defeat a monster",
			TID_QUEST_DESC_1_WITH_PROG: "Defeat <PROG> monsters",
			TID_QUEST_DESC_6_WITH_LEVEL: "Find Gear of Power <GEARLEVEL>",
			TID_QUEST_DESC_13: "Beat <LOC>",
			TID_QUEST_DESC_16_SINGLE_WITH_GEAR: "Equip <GEAR>",
			TID_START_1: "Welcome, <B>hunter</B>!",
			TID_START_2: "Grab a sword.",
			TID_SWORD: "Sword",
			TID_WANDERER: "Wanderer",
		},
		maps: { c01_m01_field: { zones: ["z_grub"] } },
		tables: {
			battle_scenes: [
				area("c01_m01_Field", { TID: "TID_FIELD" }),
				rift("W01_DG_PIT", { TID: "TID_PIT" }),
			],
			characters: [
				entry("Grub", { CharacterType: "Normal", TID: "TID_GRUB" }),
				entry("Wanderer", { CharacterType: "Normal", TID: "TID_WANDERER" }),
				entry("Visitor_Guide", { CharacterType: "Npc", TID: "TID_GUIDE" }),
			],
			gear: [
				entry("Sword", {
					EstimatedXpLevel: 1,
					ForPlayer: true,
					TID: "TID_SWORD",
					Type: "Weapon",
				}),
			],
			main_quest_step_quests: [
				entry("Start_1_1", {
					MainQuestStep: "Start_1",
					QuestBossRequired: true,
					QuestLocCond: "c01_m01_Field",
					QuestMonsterCond: "Grub",
					QuestSkinTokenReward: 25,
					QuestTargetProgress: 5,
					QuestType: 1,
					QuestXpReward: 1000,
					TID: "TID_OVERRIDE",
				}),
				entry("Start_2_1", {
					MainQuestStep: "Start_2",
					QuestGearCond: "Sword",
					QuestMapReward: "W01_DG_PIT",
					QuestType: 16,
					QuestVanityItemReward: "cos_mount_bird_01",
				}),
				entry("Start_2_2", {
					MainQuestStep: "Start_2",
					QuestLocCond: "PVP_ARENA",
					QuestMonsterCond: "Wanderer",
					QuestType: 13,
				}),
				entry("Later_1_1", { MainQuestStep: "Later_1", QuestType: 1 }),
				entry("Later_1_2", {
					MainQuestStep: "Later_1",
					QuestTargetProgress: 4,
					QuestType: 1,
				}),
				entry("Later_1_3", {
					MainQuestStep: "Later_1",
					QuestGearLevelReq: 5,
					QuestType: 6,
				}),
			],
			main_quest_steps: [
				step("Start_2", "Start", 2, {
					UnlockDailyMissionsFor: "c01_m01_Field",
				}),
				step("Start_1", "Start", 1),
				step("Hide_1", "Start", 3, { Disabled: true }),
				step("Later_1", "Later", 1),
				step("Empty_1", "Empty", 1, { Disabled: true }),
				step("TwinA_1", "TwinA", 1),
				step("TwinB_1", "TwinB", 1),
			],
			main_quests: [
				entry("Start", {
					MainQuestLine: true,
					OrderNumber: 500,
					Season: 2,
					TID: "TID_MQ_FIRST",
					XpLevelReq: 3,
				}),
				entry("Later", {
					Disabled: true,
					MainQuestReq: "Start",
					TID: "TID_MQ_LATER",
				}),
				entry("Unnamed", { TID: "TID_MISSING" }),
				entry("Empty", { TID: "TID_MQ_LATER" }),
				entry("TwinA", { TID: "TID_MQ_TWIN", Variation: 1 }),
				entry("TwinB", { TID: "TID_MQ_TWIN", Variation: 2 }),
			],
			zones: [entry("z_grub", { NPC: "Grub" })],
		},
		worlds: {
			"6": {
				campaignId: 1,
				code: 6,
				name: "Campaign 1",
				openAreas: [openArea("c01_m01_Field")],
			},
		},
	})
).entities;

const quest = (key: string): DraftEntity => {
	const found = built.find((e) => e.kind === "storyQuest" && e.key === key);
	if (!found) {
		throw new Error(`no story quest ${key}`);
	}
	return found;
};
const dataOf = (key: string): StoryQuestData =>
	quest(key).data as StoryQuestData;

describe("release rule", () => {
	test("a quest without Disabled, with a name and enabled steps is released", () => {
		expect(quest("Start").released).toBe(true);
	});

	test.each([
		["Later", "Disabled"],
		["Unnamed", "no English name"],
		["Empty", "no enabled steps"],
	])("%s is hidden: %s", (key, reason) => {
		expect(quest(key).released).toBe(false);
		expect(quest(key).releaseRule).toContain(reason);
	});

	test("quests with the same name are told apart by their Variation", () => {
		expect([quest("TwinA").variant, quest("TwinB").variant]).toEqual([
			"Variation 1",
			"Variation 2",
		]);
		expect(quest("TwinB").released).toBe(true);
	});
});

describe("import mapping", () => {
	const start = dataOf("Start");

	test("quest columns become fields", () => {
		expect(start).toMatchObject({
			mainQuestLine: true,
			orderNumber: 500,
			season: 2,
			xpLevelReq: 3,
		});
		expect(dataOf("Later").mainQuestReq).toEqual({
			key: "Start",
			kind: "storyQuest",
		});
	});

	test("enabled steps only, in StepNumber order, with chat character and line", () => {
		expect(start.steps.map((s) => [s.key, s.stepNumber])).toEqual([
			["Start_1", 1],
			["Start_2", 2],
		]);
		expect(start.steps[0]?.chatCharacter).toEqual({
			character: "Visitor_Guide",
			name: "Guide (Head Hunter)",
		});
		expect(start.steps.map((s) => s.text)).toEqual([
			"Welcome, hunter!",
			"Grab a sword.",
		]);
	});

	test("an objective keeps its type, count, place, monster and rewards", () => {
		expect(start.steps[0]?.quests).toEqual([
			{
				key: "Start_1_1",
				questBossRequired: true,
				questLocCond: {
					area: { key: "c01_m01_Field", kind: "area" },
					campaign: { key: "campaign_1", kind: "campaign" },
					scene: "c01_m01_field",
				},
				questMonsterCond: {
					character: "Grub",
					name: "Grub",
					ref: { key: "TID_GRUB", kind: "monster" },
				},
				questSkinTokenReward: 25,
				questTargetProgress: 5,
				questType: 1,
				questXpReward: 1000,
				text: "Defeat the GRUB",
			},
		]);
	});

	test("gear, map and vanity rewards resolve where the data allows", () => {
		const [gear, pvp] = start.steps[1]?.quests ?? [];
		expect(gear).toEqual({
			key: "Start_2_1",
			questGearCond: { key: "Sword", kind: "weapon" },
			questMapReward: {
				area: { key: "W01_DG_PIT", kind: "rift" },
				scene: "w01_dg_pit",
			},
			questType: 16,
			questVanityItemReward: "cos_mount_bird_01",
		});
		/* A place that is no record and a monster no map spawns stay unlinked. */
		expect(pvp).toEqual({
			key: "Start_2_2",
			questMonsterCond: { character: "Wanderer", name: "Wanderer" },
			questType: 13,
		});
	});

	test("daily missions and campaigns come from the steps' places", () => {
		expect(start.steps[1]?.unlockDailyMissionsFor?.area).toEqual({
			key: "c01_m01_Field",
			kind: "area",
		});
		expect(start.campaigns).toEqual([{ key: "campaign_1", kind: "campaign" }]);
		/* Places a quest names: its objective places, map rewards and daily missions. */
		expect(quest("Start").refs).toEqual([
			{ key: "c01_m01_Field", kind: "area" },
			{ key: "W01_DG_PIT", kind: "rift" },
			{ key: "campaign_1", kind: "campaign" },
		]);
	});
});

describe("objective texts from the TID_QUEST_DESC templates", () => {
	test("the row's own TID wins, else the variant that fits the count", () => {
		/* Start_2_1 (Equip <GEAR>) and Start_2_2 (Beat <LOC>) would name records, so they stay without. */
		const startTexts = dataOf("Start").steps.flatMap((s) =>
			s.quests.map((q) => q.text)
		);
		expect(startTexts).toEqual(["Defeat the GRUB", undefined, undefined]);
		expect(dataOf("Later").steps[0]?.quests.map((q) => q.text)).toEqual([
			"Defeat a monster",
			"Defeat 4 monsters",
			"Find Gear of Power 5",
		]);
	});
});

describe("stats", () => {
	test("XpLevelReq is labelled XP level needed", () => {
		expect(quest("Start").stats).toContainEqual({
			label: "XP level needed",
			source: "main_quests.XpLevelReq",
			value: 3,
		});
	});
});
