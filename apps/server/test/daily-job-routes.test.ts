import { afterAll, beforeAll, expect, test } from "bun:test";

import {
	GameEntityModel,
	GameVersionModel,
	UiArtModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import { entityArtUrl, ICON_URL_SIZE, uiArtUrl } from "@mocodb/game-data/art";
import {
	type DailyJobBag,
	type DailyJobList,
	type DailyJobReward,
	itemArtName,
} from "@mocodb/game-data/daily-jobs";
import type { EntityRef } from "@mocodb/game-data/entity";
import { Hono } from "hono";

import { createGameRoutes } from "../src/routes/game";
import { areaData, HIDDEN_WORD, shown, versionRow } from "./game-fixtures";

/*
 * GET /api/daily-jobs. Two made-up versions: the older one was imported
 * before daily jobs were read, the newer one has pools on two released
 * areas, none on a third, and one on an area that is not released.
 */

const OLD = "5.0.0";
const NEW = "5.1.0";
const CAMPAIGN: EntityRef = { key: "Campaign_1", kind: "campaign" };

const pool = (
	id: string,
	resource: string,
	rewards = ["2000 XP"]
): DailyJobBag => ({
	id,
	jobs: [
		{
			key: `TID_JOB_${resource}`,
			targets: [{ amount: 20, key: resource, name: resource, sources: [] }],
			text: `Collect 20 ${resource}`,
		},
	],
	pick: 1,
	rewards,
});

const XP_REWARD: DailyJobReward = {
	amount: 2000,
	name: "XP",
	text: "2000 XP",
	xp: true,
};
const CORE_REWARDS = ["2000 XP", "3 x Dodge Core", "1 x Ghost Core"];

/** A bag as the API answers it: each reward line also as an item. */
const answered = (
	bag: DailyJobBag,
	rewardItems: DailyJobReward[] = [XP_REWARD]
): DailyJobBag => ({ ...bag, rewardItems });

const place = (
	version: string,
	key: string,
	name: string,
	dailyJobs?: DailyJobBag[]
) =>
	shown(version, "area", key, name, {
		data: { ...areaData(key.toLowerCase(), CAMPAIGN), dailyJobs },
	});

const OLD_RECORDS = [place(OLD, "c01_m02_Temple", "Temple's Edge")];

/** Content-hash style file names of the made-up pictures. */
const GRUB_ICON = `${"3".repeat(20)}.webp`;
const FANG_ICON = `${"4".repeat(20)}.webp`;
const GRUB: EntityRef = { key: "Grub", kind: "monster" };

/** Fang drops from Grub (released, with an icon) and a monster that is not. */
const fangPool: DailyJobBag = {
	...pool("23/3", "Fang"),
	jobs: [
		{
			key: "TID_JOB_Fang",
			targets: [
				{
					amount: 20,
					key: "Fang",
					name: "Fang",
					sources: [
						{ character: "Grub", name: "Grub", ref: GRUB },
						{
							character: "Ghost",
							name: "Ghost",
							ref: { key: "Ghost", kind: "monster" },
						},
					],
				},
			],
			text: "Collect 20 Fang",
		},
	],
};

const NEW_RECORDS = [
	place(NEW, "c01_m03_Ruins", "Overgrown Ruins", [fangPool]),
	{
		...shown(NEW, "monster", "Grub", "Grub"),
		art: {
			icon: { files: { [ICON_URL_SIZE]: GRUB_ICON }, height: 256, width: 256 },
		},
	},
	place(NEW, "c01_m02_Temple", "Temple's Edge", [
		pool("24/3", "Brow"),
		pool("25/0", "Scale"),
	]),
	place(NEW, "c01_m04_Cliffs", "Windy Cliffs", [
		pool("30/1", "Claw", CORE_REWARDS),
	]),
	place(NEW, "c01_m01_Village", "Shrine Village"),
	shown(NEW, "upgradeCore", "DodgeCore", "Dodge Core"),
	{ ...shown(NEW, "upgradeCore", "GhostCore", "Ghost Core"), released: false },
	{
		...place(NEW, `c01_m09_${HIDDEN_WORD}`, `${HIDDEN_WORD} Hollow`, [
			pool("1/0", HIDDEN_WORD),
		]),
		released: false,
	},
];

const app = new Hono().route("/api", createGameRoutes());
let database: TestDatabase | undefined;

const getJson = async (path: string): Promise<DailyJobList> => {
	const response = await app.request(`/api${path}`);
	expect(response.status).toBe(200);
	expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
	return (await response.json()) as DailyJobList;
};

beforeAll(async () => {
	database = await connectTestDatabase("daily_jobs");
	await Promise.all([GameEntityModel.init(), GameVersionModel.init()]);
	await GameEntityModel.insertMany([...OLD_RECORDS, ...NEW_RECORDS]);
	await UiArtModel.create({
		art: { files: { "96": FANG_ICON }, height: 96, width: 96 },
		gameVersion: NEW,
		group: "item",
		label: "Fang",
		name: itemArtName("Fang"),
	});
	await GameVersionModel.insertMany([
		versionRow(OLD, OLD_RECORDS),
		versionRow(NEW, NEW_RECORDS),
	]);
});

afterAll(async () => {
	await database?.close();
});

test("released areas with pools, in map order, with the reset hour", async () => {
	const list = await getJson("/daily-jobs");
	expect(list.gameVersion).toBe(NEW);
	expect(list.resetUtcHour).toBe(9);
	expect(list.places.map((item) => item.name)).toEqual([
		"Temple's Edge",
		"Overgrown Ruins",
		"Windy Cliffs",
	]);
	expect(list.places[0]).toEqual({
		bags: [answered(pool("24/3", "Brow")), answered(pool("25/0", "Scale"))],
		campaign: CAMPAIGN,
		key: "c01_m02_Temple",
		name: "Temple's Edge",
		slug: "temples-edge",
	});
	expect(JSON.stringify(list)).not.toContain(HIDDEN_WORD);
});

test("a reward line naming a released core links its record, never an unreleased one", async () => {
	const list = await getJson("/daily-jobs");
	expect(list.places[2]?.bags[0]?.rewardItems).toEqual([
		XP_REWARD,
		{
			amount: 3,
			name: "Dodge Core",
			record: { key: "DodgeCore", kind: "upgradeCore", slug: "dodge-core" },
			text: "3 x Dodge Core",
			xp: false,
		},
		{ amount: 1, name: "Ghost Core", text: "1 x Ghost Core", xp: false },
	]);
});

test("a job's item has its game icon and its released monsters their picture", async () => {
	const list = await getJson("/daily-jobs");
	const target = list.places[1]?.bags[0]?.jobs[0]?.targets[0];
	expect(target?.iconUrl).toBe(uiArtUrl("item-fang", "96", FANG_ICON));
	expect(target?.sources).toEqual([
		{
			character: "Grub",
			imageUrl: entityArtUrl(
				"icon",
				"monster",
				"grub",
				ICON_URL_SIZE,
				GRUB_ICON
			),
			name: "Grub",
			ref: GRUB,
			slug: "grub",
		},
	]);
	const brow = list.places[0]?.bags[0]?.jobs[0]?.targets[0];
	expect(brow?.iconUrl).toBeUndefined();
});

test("an import from before daily jobs were read has no places", async () => {
	expect(await getJson(`/daily-jobs?version=${OLD}`)).toEqual({
		gameVersion: OLD,
		places: [],
		resetUtcHour: 9,
	});
	expect(await getJson("/daily-jobs?version=0.0.1")).toEqual({
		places: [],
		resetUtcHour: 9,
	});
});
