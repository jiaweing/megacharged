import { afterAll, beforeAll, expect, test } from "bun:test";

import {
	GameEntityModel,
	GameVersionModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { DailyJobBag, DailyJobList } from "@mocodb/game-data/daily-jobs";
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

const pool = (id: string, resource: string): DailyJobBag => ({
	id,
	jobs: [
		{
			key: `TID_JOB_${resource}`,
			targets: [{ amount: 20, key: resource, name: resource, sources: [] }],
			text: `Collect 20 ${resource}`,
		},
	],
	pick: 1,
	rewards: ["2000 XP"],
});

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

const NEW_RECORDS = [
	place(NEW, "c01_m03_Ruins", "Overgrown Ruins", [pool("23/3", "Fang")]),
	place(NEW, "c01_m02_Temple", "Temple's Edge", [
		pool("24/3", "Brow"),
		pool("25/0", "Scale"),
	]),
	place(NEW, "c01_m01_Village", "Shrine Village"),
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
	]);
	expect(list.places[0]).toEqual({
		bags: [pool("24/3", "Brow"), pool("25/0", "Scale")],
		campaign: CAMPAIGN,
		key: "c01_m02_Temple",
		name: "Temple's Edge",
		slug: "temples-edge",
	});
	expect(JSON.stringify(list)).not.toContain(HIDDEN_WORD);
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
