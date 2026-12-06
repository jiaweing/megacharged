import { afterAll, beforeAll, expect, test } from "bun:test";

import {
	GameEntityModel,
	GameVersionModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type {
	EntityDetail,
	EntitySummary,
	SearchResult,
	SpawnArea,
	VersionDiff,
} from "@mocodb/game-data/api";
import type { CreatureData, EntityRef } from "@mocodb/game-data/entity";
import { Hono } from "hono";

import { createGameRoutes } from "../src/routes/game";
import { seedChanges, shown, versionRow } from "./game-fixtures";

/*
 * Records with the same name carry a `variant`; every response that names a
 * record hands it out, so no two entries of a list read the same. Made-up
 * records, nothing from the game.
 */

const OLD = "2.0.0";
const NEW = "2.1.0";
const tier = (number: number): EntityRef => ({
	key: `deep_pit_t${number}`,
	kind: "rift",
});
const pit = (version: string, number?: number) =>
	shown(version, "rift", number ? tier(number).key : "deep_pit", "Deep Pit", {
		variant: number ? `Tier ${number}` : undefined,
	});
const moleData: CreatureData = {
	spawns: [{ area: tier(2), encounter: false, placements: 1, zone: "pit" }],
	variants: [],
};
const OLD_RECORDS = [pit(OLD), pit(OLD, 2)];
const NEW_RECORDS = [
	pit(NEW, 10),
	pit(NEW, 2),
	pit(NEW),
	shown(NEW, "monster", "pit_mole", "Pit Mole", {
		data: moleData,
		refs: [tier(2)],
	}),
];

const app = new Hono().route("/api", createGameRoutes());
let database: TestDatabase | undefined;

const getJson = async <T>(path: string): Promise<T> => {
	const response = await app.request(`/api${path}`);
	expect(response.status).toBe(200);
	return (await response.json()) as T;
};

beforeAll(async () => {
	database = await connectTestDatabase("variant");
	await Promise.all([GameEntityModel.init(), GameVersionModel.init()]);
	await GameEntityModel.insertMany([...OLD_RECORDS, ...NEW_RECORDS]);
	await GameVersionModel.insertMany([
		versionRow(OLD, OLD_RECORDS),
		versionRow(NEW, NEW_RECORDS),
	]);
	await seedChanges([
		[OLD, OLD_RECORDS],
		[NEW, NEW_RECORDS],
	]);
});

afterAll(async () => {
	await database?.close();
});

test("a list orders same-named records by variant, numbers in order", async () => {
	const { items } = await getJson<{ items: EntitySummary[] }>("/entities/rift");
	expect(items.map((item) => [item.name, item.variant, item.slug])).toEqual([
		["Deep Pit", undefined, "deep-pit"],
		["Deep Pit", "Tier 2", "deep-pit-tier-2"],
		["Deep Pit", "Tier 10", "deep-pit-tier-10"],
	]);
});

test("the detail, its links and the spawn areas carry the variant", async () => {
	const { entity } = await getJson<{ entity: EntityDetail }>(
		"/entities/rift/deep-pit-tier-2"
	);
	expect(entity.variant).toBe("Tier 2");
	const mole = await getJson<{ entity: EntityDetail }>(
		"/entities/monster/pit-mole"
	);
	expect(mole.entity.variant).toBeUndefined();
	expect(mole.entity.refs).toEqual([
		expect.objectContaining({ name: "Deep Pit", variant: "Tier 2" }),
	]);
	expect(mole.entity.linked).toMatchObject({
		"rift:deep_pit_t2": { variant: "Tier 2" },
	});
	const { areas } = await getJson<{ areas: SpawnArea[] }>(
		"/spawns/monster/pit-mole"
	);
	expect(areas.map((area) => [area.name, area.variant])).toEqual([
		["Deep Pit", "Tier 2"],
	]);
});

test("search finds a variant by its words and returns it", async () => {
	const { results } = await getJson<{ results: SearchResult[] }>(
		"/search?q=pit%20tier%2010"
	);
	expect(results.map((result) => [result.name, result.variant])).toEqual([
		["Deep Pit", "Tier 10"],
	]);
	const all = await getJson<{ results: SearchResult[] }>("/search?q=deep");
	expect(all.results.map((result) => result.variant)).toEqual([
		undefined,
		"Tier 2",
		"Tier 10",
	]);
});

test("the patch diff names the variant of an added record", async () => {
	const { diff } = await getJson<{ diff: VersionDiff }>(`/diff/${NEW}`);
	expect(
		diff.added.map((change) => [change.name, change.variant]).sort()
	).toEqual([
		["Deep Pit", "Tier 10"],
		["Pit Mole", undefined],
	]);
});
