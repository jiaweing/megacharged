import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { listFacts, type WorldIndex } from "@mocodb/db/list-facts";
import {
	GameEntityModel,
	GameVersionModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { EntitySummary, SearchResult } from "@mocodb/game-data/api";
import type { EntityData } from "@mocodb/game-data/entity";
import { Hono } from "hono";

import { createGameRoutes } from "../src/routes/game";
import { HIDDEN_WORD, NEW_VERSION, shown, versionRow } from "./game-fixtures";

/*
 * What the lists are filtered by, in the answers of GET /entities/:kind.
 * Made-up records only.
 */

const WORLDS: WorldIndex = {
	places: new Map([
		["area:north", "Snow"],
		["rift:deep", "Sand"],
	]),
	worlds: new Map([["Snow", "Snow"]]),
};

const at = (kind: string, key: string) => ({ area: { key, kind } });

describe("what a list entry is filtered by", () => {
	test("a cosmetic: rarity, collection and each way to get it once", () => {
		const sprint = { track: "free", type: "sprint" };
		expect(
			listFacts(
				"outfit",
				{
					collection: "Paper Hats",
					rarity: "Epic",
					sources: [sprint, sprint, { type: "starter" }],
				},
				WORLDS
			)
		).toEqual({
			collection: "Paper Hats",
			rarity: "Epic",
			sources: ["sprintFree", "starter"],
		});
		for (const kind of ["emote", "ride", "title"] as const) {
			expect(listFacts(kind, { rarity: "Epic" }, WORLDS)).toEqual({
				rarity: "Epic",
			});
		}
	});

	test("a weapon skin: also its weapon, and golden only when it is", () => {
		expect(
			listFacts(
				"weaponSkin",
				{ golden: true, rarity: "Basic", weaponName: "Paper Blade" },
				WORLDS
			)
		).toEqual({ golden: true, rarity: "Basic", weapon: "Paper Blade" });
		expect(listFacts("weaponSkin", { golden: false }, WORLDS)).toEqual({});
	});

	test("a place: its world, when that is released", () => {
		expect(listFacts("area", { worldType: "Snow" }, WORLDS)).toEqual({
			worlds: ["Snow"],
		});
		expect(listFacts("area", { worldType: "Hidden" }, WORLDS)).toEqual({});
	});

	test("a creature: the worlds of the released places it spawns in", () => {
		const spawns = [
			at("area", "north"),
			at("rift", "deep"),
			at("area", "north"),
			at("area", "hidden"),
		];
		expect(listFacts("boss", { spawns }, WORLDS)).toEqual({
			worlds: ["Sand", "Snow"],
		});
	});

	test("says nothing the data does not say", () => {
		expect(listFacts("outfit", undefined, WORLDS)).toEqual({});
		expect(listFacts("weapon", { rarity: "Epic" }, WORLDS)).toEqual({});
	});
});

const RECORDS = [
	shown(NEW_VERSION, "world", "Snow", "Snow"),
	{
		...shown(NEW_VERSION, "world", "Hidden", `${HIDDEN_WORD} world`),
		released: false,
	},
	shown(NEW_VERSION, "rift", "deep", "Deep Rift", {
		data: { worldType: "Snow" } as unknown as EntityData,
	}),
	shown(NEW_VERSION, "rift", "dark", "Dark Rift", {
		data: { worldType: "Hidden" } as unknown as EntityData,
	}),
	shown(NEW_VERSION, "boss", "yeti", "Yeti", {
		data: {
			spawns: [at("rift", "deep"), at("rift", "dark")],
		} as unknown as EntityData,
	}),
	shown(NEW_VERSION, "outfit", "hat", "Paper Hat", {
		data: {
			collection: "Paper",
			rarity: "Epic",
			sources: [{ name: "x", reward: 1, track: "premium", type: "sprint" }],
		} as unknown as EntityData,
	}),
];

describe("GET /entities/:kind, the filter fields", () => {
	const app = new Hono().route("/api", createGameRoutes());
	let database: TestDatabase | undefined;

	beforeAll(async () => {
		database = await connectTestDatabase("list_facts");
		await Promise.all([GameEntityModel.init(), GameVersionModel.init()]);
		await GameEntityModel.insertMany(RECORDS);
		await GameVersionModel.insertMany([versionRow(NEW_VERSION, RECORDS)]);
	});
	afterAll(async () => {
		await database?.close();
	});

	const list = async (kind: string): Promise<EntitySummary[]> => {
		const response = await app.request(`/api/entities/${kind}`);
		return ((await response.json()) as { items: EntitySummary[] }).items;
	};

	test("an outfit carries its rarity, collection and source", async () => {
		const [hat] = await list("outfit");
		expect(hat).toMatchObject({
			collection: "Paper",
			rarity: "Epic",
			sources: ["sprintPremium"],
		});
	});

	test("a place names its world, never an unreleased one", async () => {
		const rifts = await list("rift");
		expect(rifts.map(({ name, worlds }) => [name, worlds])).toEqual([
			["Dark Rift", undefined],
			["Deep Rift", ["Snow"]],
		]);
		expect((await list("boss"))[0]?.worlds).toEqual(["Snow"]);
	});

	test("a search result stays without them", async () => {
		const response = await app.request("/api/search?q=paper");
		const { results } = (await response.json()) as { results: SearchResult[] };
		expect(results[0]?.name).toBe("Paper Hat");
		expect(results[0]).not.toHaveProperty("rarity");
	});
});
