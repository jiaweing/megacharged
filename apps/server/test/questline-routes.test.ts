import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import {
	GameEntityModel,
	GameVersionModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { StoryQuestList } from "@mocodb/game-data/api";
import type { EntityRef, QuestlineData } from "@mocodb/game-data/entity";
import type {
	QuestlineDetails,
	QuestlineStep,
} from "@mocodb/game-data/questline";
import type { QuestPlace, StoryQuestData } from "@mocodb/game-data/story-quest";
import { Hono } from "hono";

import { createGameRoutes } from "../src/routes/game";
import { areaData, HIDDEN_WORD, shown, versionRow } from "./game-fixtures";

/*
 * Questlines in GET /api/quests next to the story quests, and the plain form
 * of GET /api/entities/questline. Made-up records, nothing from the game.
 */

const VERSION = "5.0.0";
const CACHE = "public, max-age=300";
const CAMPAIGN: EntityRef = { key: "campaign_5", kind: "campaign" };
const DOCKS: EntityRef = { key: "c05_docks", kind: "area" };
const CAVE: EntityRef = { key: `${HIDDEN_WORD}_cave`, kind: "area" };
const PIT: EntityRef = { key: "pit_dojo", kind: "dojo" };
const RIFT: EntityRef = { key: "lonely_rift", kind: "rift" };
const SEA_CORE: EntityRef = { key: "SeaCore", kind: "upgradeCore" };
const DEEP_CORE: EntityRef = { key: `${HIDDEN_WORD}Core`, kind: "upgradeCore" };

const placeOf = (area: EntityRef, campaign?: EntityRef): QuestPlace => ({
	area,
	...(campaign ? { campaign } : {}),
	scene: area.key,
});

const steps: QuestlineStep[] = [
	{
		key: "TID_HARBOUR_1",
		objectives: [
			{
				amount: 4,
				name: "Rope",
				text: "4 x Rope",
				type: "resource",
				x: 1,
				y: 2,
			},
			{
				markerId: "p0",
				name: "Skipper",
				text: "Meet skipper",
				type: "meet",
				x: 3,
				y: 1,
			},
		],
		place: placeOf(DOCKS, CAMPAIGN),
		reward: {
			amount: 2,
			ref: SEA_CORE,
			text: "2 x Sea Core",
			type: "resource",
		},
		text: "Collect 4 Rope",
	},
	{
		key: "TID_HARBOUR_2",
		objectives: [
			{ markerId: "e3", text: "Clear Chaos Fog 3", type: "encounter" },
		],
		place: placeOf(CAVE, CAMPAIGN),
		reward: {
			amount: 1,
			ref: DEEP_CORE,
			text: "1 x Deep Core",
			type: "resource",
		},
		text: "Clear the cave",
	},
	{
		key: "TID_HARBOUR_3",
		objectives: [],
		place: placeOf(DOCKS, CAMPAIGN),
		reward: {
			amount: 50,
			text: "50 x Universal energy",
			type: "universalEnergy",
		},
		text: "Rest",
	},
];
const harbour: QuestlineDetails = {
	areas: [CAVE, DOCKS],
	campaign: CAMPAIGN,
	steps,
};
const oldForm: QuestlineData = {
	area: DOCKS,
	steps: [{ objectives: ["1 x Rope"], reward: "100 XP", text: "Old step" }],
};
const story: StoryQuestData = {
	campaigns: [CAMPAIGN],
	steps: [
		{
			key: "Ship_1",
			quests: [
				{
					key: "Ship_1_1",
					questLocCond: placeOf(DOCKS, CAMPAIGN),
					questType: 13,
				},
			],
			stepNumber: 1,
		},
	],
};

const RECORDS = [
	shown(VERSION, "campaign", CAMPAIGN.key, "Campaign Five"),
	shown(VERSION, "area", DOCKS.key, "Docks", {
		data: areaData(DOCKS.key, CAMPAIGN),
	}),
	{
		...shown(VERSION, "area", CAVE.key, HIDDEN_WORD, {
			data: areaData(CAVE.key, CAMPAIGN),
		}),
		released: false,
	},
	shown(VERSION, "dojo", PIT.key, "Pit Dojo"),
	shown(VERSION, "rift", RIFT.key, "Lonely Rift"),
	shown(VERSION, "upgradeCore", SEA_CORE.key, "Sea Core"),
	{
		...shown(VERSION, "upgradeCore", DEEP_CORE.key, HIDDEN_WORD),
		released: false,
	},
	shown(VERSION, "questline", "HarbourRun", "Harbour Run", { data: harbour }),
	shown(VERSION, "questline", "OldForm", "Old Form", { data: oldForm }),
	{
		...shown(VERSION, "questline", `${HIDDEN_WORD}Line`, HIDDEN_WORD, {
			data: harbour,
		}),
		released: false,
	},
	shown(VERSION, "storyQuest", "Ship", "Ship Ahoy", { data: story }),
];

const app = new Hono().route("/api", createGameRoutes());
let database: TestDatabase | undefined;

const quests = async (query = ""): Promise<StoryQuestList> => {
	const response = await app.request(`/api/quests${query}`);
	expect(response.status).toBe(200);
	expect(response.headers.get("Cache-Control")).toBe(CACHE);
	return (await response.json()) as StoryQuestList;
};
const keys = (list: StoryQuestList) => ({
	questlines: list.questlines.map((item) => item.key),
	quests: list.quests.map((item) => item.key),
});

beforeAll(async () => {
	database = await connectTestDatabase("questlines");
	await Promise.all([GameEntityModel.init(), GameVersionModel.init()]);
	await GameEntityModel.insertMany(RECORDS);
	await GameVersionModel.insertMany([versionRow(VERSION, RECORDS)]);
});

afterAll(async () => {
	await database?.close();
});

describe("GET /api/quests with questlines", () => {
	test("gives released story quests and questlines side by side", async () => {
		expect(keys(await quests())).toEqual({
			questlines: ["HarbourRun"],
			quests: ["Ship"],
		});
		expect(keys(await quests(`?version=${VERSION}`))).toEqual({
			questlines: ["HarbourRun"],
			quests: ["Ship"],
		});
	});

	test("filters both arrays by campaign and by area", async () => {
		const both = { questlines: ["HarbourRun"], quests: ["Ship"] };
		expect(keys(await quests("?campaign=campaign-five"))).toEqual(both);
		expect(keys(await quests("?area=docks"))).toEqual(both);
	});

	test("a released place without questlines gives empty arrays", async () => {
		const none = { questlines: [], quests: [] };
		expect(keys(await quests("?dojo=pit-dojo"))).toEqual(none);
		expect(keys(await quests("?rift=lonely-rift"))).toEqual(none);
	});

	test("hidden areas, places and gear rewards leave no trace", async () => {
		const list = await quests();
		const [item] = list.questlines;
		expect(item?.data.areas).toEqual([DOCKS]);
		expect(item?.data.campaign).toEqual(CAMPAIGN);
		const [first, second, third] = item?.data.steps ?? [];
		expect(first).toEqual(steps[0]);
		expect(second).toEqual({
			key: "TID_HARBOUR_2",
			objectives: [
				{ markerId: "e3", text: "Clear Chaos Fog 3", type: "encounter" },
			],
			text: "Clear the cave",
		});
		expect(third?.reward?.type).toBe("universalEnergy");
		expect(item?.linked).toMatchObject({
			"area:c05_docks": { slug: "docks" },
			"campaign:campaign_5": { slug: "campaign-five" },
			"upgradeCore:SeaCore": { slug: "sea-core" },
		});
		expect(list.maps).toEqual({
			"area:c05_docks": { mapImageUrl: "/api/maps/area/docks.png" },
		});
		const body = JSON.stringify(list);
		expect(body).not.toContain(HIDDEN_WORD);
		expect(body).not.toContain("Deep Core");
	});

	test("a filter naming no released record is 404, two places 400", async () => {
		const status = async (query: string) =>
			(await app.request(`/api/quests${query}`)).status;
		expect(await status("?campaign=nowhere")).toBe(404);
		expect(await status(`?area=${HIDDEN_WORD}`)).toBe(404);
		expect(await status("?area=docks&dojo=pit-dojo")).toBe(400);
	});
});

describe("GET /api/entities/questline keeps its plain form", () => {
	const entity = async (slug: string) => {
		const response = await app.request(`/api/entities/questline/${slug}`);
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe(CACHE);
		return (
			(await response.json()) as { entity: { data: unknown; linked: object } }
		).entity;
	};

	test("area, then steps of objective lines, old reward types and text", async () => {
		const { data, linked } = await entity("harbour-run");
		expect(JSON.stringify(data)).toBe(
			JSON.stringify({
				area: DOCKS,
				steps: [
					{
						objectives: ["4 x Rope", "Meet skipper"],
						reward: "2 x Sea Core",
						text: "Collect 4 Rope",
					},
					{
						objectives: ["Clear Chaos Fog 3"],
						reward: "1 x Deep Core",
						text: "Clear the cave",
					},
					{ objectives: [], text: "Rest" },
				],
			})
		);
		expect(Object.keys(linked)).toEqual(["area:c05_docks"]);
	});

	test("a record imported before the rich form passes as stored", async () => {
		expect((await entity("old-form")).data).toEqual(oldForm);
	});
});
