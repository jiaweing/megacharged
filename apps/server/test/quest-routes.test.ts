import { afterAll, beforeAll, expect, test } from "bun:test";

import {
	GameEntityModel,
	GameVersionModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { StoryQuestList } from "@mocodb/game-data/api";
import type { EntityRef } from "@mocodb/game-data/entity";
import type { QuestPlace, StoryQuestData } from "@mocodb/game-data/story-quest";
import { Hono } from "hono";

import { createGameRoutes } from "../src/routes/game";
import { areaData, HIDDEN_WORD, shown, versionRow } from "./game-fixtures";

/*
 * GET /api/quests: released story quests, by campaign or place, through the
 * release gate. Made-up records, nothing from the game.
 */

const VERSION = "4.0.0";
const CAMPAIGN: EntityRef = { key: "campaign_9", kind: "campaign" };
const DOCKS: EntityRef = { key: "c09_docks", kind: "area" };
const HIDDEN_CAVE: EntityRef = { key: `${HIDDEN_WORD}_cave`, kind: "area" };
const PIT: EntityRef = { key: "pit_dojo", kind: "dojo" };

const place = (area: EntityRef, campaign?: EntityRef): QuestPlace => ({
	area,
	...(campaign ? { campaign } : {}),
	scene: area.key,
});

const harbourData: StoryQuestData = {
	campaigns: [CAMPAIGN],
	orderNumber: 500,
	steps: [
		{
			key: "Harbour_1",
			quests: [
				{
					key: "Harbour_1_1",
					questLocCond: place(DOCKS, CAMPAIGN),
					questTargetProgress: 3,
					questType: 1,
					questXpReward: 500,
				},
				{
					key: "Harbour_1_2",
					questLocCond: place(HIDDEN_CAVE, CAMPAIGN),
					questType: 13,
				},
			],
			stepNumber: 1,
			unlockDailyMissionsFor: place(DOCKS, CAMPAIGN),
		},
	],
};
const trainingData: StoryQuestData = {
	campaigns: [],
	orderNumber: 100,
	steps: [
		{
			key: "Training_1",
			quests: [
				{ key: "Training_1_1", questLocCond: place(PIT), questType: 13 },
			],
			stepNumber: 1,
		},
	],
};

const quest = (key: string, name: string, data: StoryQuestData) =>
	shown(VERSION, "storyQuest", key, name, { data });

const RECORDS = [
	shown(VERSION, "campaign", CAMPAIGN.key, "Campaign Nine"),
	shown(VERSION, "area", DOCKS.key, "Docks", {
		data: areaData(DOCKS.key, CAMPAIGN),
	}),
	shown(VERSION, "dojo", PIT.key, "Pit Dojo"),
	{
		...shown(VERSION, "area", HIDDEN_CAVE.key, HIDDEN_WORD, {
			data: areaData(HIDDEN_CAVE.key, CAMPAIGN),
		}),
		released: false,
	},
	quest("Harbour", "Harbour Trouble", harbourData),
	quest("Training", "Training Day", trainingData),
	{
		...quest("Secret", `${HIDDEN_WORD} quest`, trainingData),
		released: false,
	},
];

const app = new Hono().route("/api", createGameRoutes());
let database: TestDatabase | undefined;

const quests = async (query = ""): Promise<StoryQuestList> => {
	const response = await app.request(`/api/quests${query}`);
	expect(response.status).toBe(200);
	expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
	return (await response.json()) as StoryQuestList;
};

beforeAll(async () => {
	database = await connectTestDatabase("quests");
	await Promise.all([GameEntityModel.init(), GameVersionModel.init()]);
	await GameEntityModel.insertMany(RECORDS);
	await GameVersionModel.insertMany([versionRow(VERSION, RECORDS)]);
});

afterAll(async () => {
	await database?.close();
});

test("lists released story quests by OrderNumber", async () => {
	const { quests: items } = await quests();
	expect(items.map((item) => item.key)).toEqual(["Training", "Harbour"]);
});

test("filters by campaign and by area or dojo", async () => {
	const byCampaign = await quests("?campaign=campaign-nine");
	expect(byCampaign.quests.map((item) => item.key)).toEqual(["Harbour"]);
	const byArea = await quests("?area=docks");
	expect(byArea.quests.map((item) => item.key)).toEqual(["Harbour"]);
	const byDojo = await quests("?dojo=pit-dojo");
	expect(byDojo.quests.map((item) => item.key)).toEqual(["Training"]);
});

test("a hidden place leaves the objective without any trace of it", async () => {
	const { quests: items } = await quests("?campaign=campaign-nine");
	const [harbour] = items;
	const objectives = harbour?.data.steps[0]?.quests ?? [];
	expect(objectives.map((item) => item.questLocCond?.area.key)).toEqual([
		DOCKS.key,
		undefined,
	]);
	expect(harbour?.linked).toMatchObject({
		"area:c09_docks": { slug: "docks" },
	});
	expect(JSON.stringify(items)).not.toContain(HIDDEN_WORD);
});

test("maps of the released places come along, hidden ones never", async () => {
	const list = await quests();
	expect(list.maps).toEqual({
		"area:c09_docks": { mapImageUrl: "/api/maps/area/docks.png" },
	});
	expect(JSON.stringify(list)).not.toContain(HIDDEN_WORD);
});

test("an unknown or hidden filter answers 404, two places 400", async () => {
	expect((await app.request("/api/quests?campaign=nowhere")).status).toBe(404);
	expect((await app.request(`/api/quests?area=${HIDDEN_WORD}`)).status).toBe(
		404
	);
	expect(
		(await app.request("/api/quests?area=docks&dojo=pit-dojo")).status
	).toBe(400);
});

test("story quests are an entity kind too", async () => {
	const response = await app.request("/api/entities/storyQuest");
	const { items } = (await response.json()) as { items: { key: string }[] };
	expect(items.map((item) => item.key).sort()).toEqual(["Harbour", "Training"]);
});
