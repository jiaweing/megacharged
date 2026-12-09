import { afterAll, beforeAll, expect, test } from "bun:test";

import {
	GameEntityModel,
	GameVersionModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { EntityHistory, VersionDiff } from "@mocodb/game-data/api";
import type { RiftData } from "@mocodb/game-data/entity";
import type { Target, TargetList } from "@mocodb/game-data/targets";
import { Hono } from "hono";

import { createGameRoutes } from "../src/routes/game";
import { HIDDEN_WORD, seedChanges, shown, versionRow } from "./game-fixtures";

/*
 * GET /api/targets, and a changed target in the version history. Two
 * made-up versions: the older one was imported before dojo targets were
 * read (its dojo has none), the newer one raises a score goal.
 */

const OLD = "4.0.0";
const NEW = "4.1.0";

const score = (goal: number, value: number): Target => ({
	goal,
	measure: "score",
	source: `battle_scenes.ScoreTreshold${goal}`,
	value,
});

const time = (goal: number, value: number): Target => ({
	goal,
	measure: "time",
	source: "achievements.TargetTime",
	value,
	weapon: "Techno Fists",
});

const scene = (
	worldType: string,
	targets?: Target[],
	timeInSeconds = 180
): RiftData => ({
	enemyModifiers: { boss: {}, large: {}, small: {} },
	randomEvents: [],
	scene: "scene",
	sceneType: "Dungeon",
	timeInSeconds,
	worldType,
	...(targets ? { targets } : {}),
	bosses: [],
	monsters: [],
});

const worlds = (version: string) => [
	shown(version, "world", "Dragonling", "Dragonling"),
	shown(version, "world", "Cat", "Cat"),
	shown(version, "world", "MocoGym", "MocoGym"),
];

const OLD_RECORDS = [
	...worlds(OLD),
	shown(OLD, "rift", "W01_SH_SQUARE", "Ceremonial Square", {
		data: scene("Dragonling", [score(1, 500), score(2, 700), score(3, 900)]),
		hash: "square-1",
	}),
	shown(OLD, "dojo", "W00_DG_DOJO_JAX", "Jax Beat", {
		data: scene("MocoGym", undefined, 120),
		hash: "jax-1",
	}),
];

const NEW_RECORDS = [
	...worlds(NEW),
	shown(NEW, "rift", "W01_SH_SQUARE", "Ceremonial Square", {
		data: scene("Dragonling", [score(1, 500), score(2, 700), score(3, 950)]),
		hash: "square-2",
	}),
	shown(NEW, "rift", "W03_SH_MOLTEN", "Molten Score", {
		data: scene("Cat", [score(1, 400), score(2, 600)]),
	}),
	shown(NEW, "rift", "W01_DG_CAVE", "Dark Cave", { data: scene("Dragonling") }),
	shown(NEW, "dojo", "W00_DG_DOJO_JAX", "Jax Beat", {
		data: scene("MocoGym", [time(1, 80), time(2, 60)], 120),
		hash: "jax-2",
	}),
	{
		...shown(NEW, "rift", `${HIDDEN_WORD}_HUNT`, `${HIDDEN_WORD} Hunt`, {
			data: scene("Dragonling", [score(1, 250)]),
		}),
		released: false,
	},
];

const app = new Hono().route("/api", createGameRoutes());
let database: TestDatabase | undefined;

const get = (path: string) => app.request(`/api${path}`);

const getJson = async <T>(path: string): Promise<T> => {
	const response = await get(path);
	expect(response.status).toBe(200);
	return (await response.json()) as T;
};

const names = (list: TargetList) =>
	list.places.map((place) => [place.kind, place.name]);

beforeAll(async () => {
	database = await connectTestDatabase("targets");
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

test("released rifts and dojos with targets, by kind, then world, then name", async () => {
	const response = await get("/targets");
	expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
	const list = (await response.json()) as TargetList;
	expect(list.gameVersion).toBe(NEW);
	expect(names(list)).toEqual([
		["rift", "Molten Score"],
		["rift", "Ceremonial Square"],
		["dojo", "Jax Beat"],
	]);
	expect(list.places[2]).toEqual({
		key: "W00_DG_DOJO_JAX",
		kind: "dojo",
		name: "Jax Beat",
		slug: "jax-beat",
		targets: [time(1, 80), time(2, 60)],
		timeLimit: 120,
		world: { key: "MocoGym", kind: "world", name: "MocoGym", slug: "mocogym" },
	});
	expect(JSON.stringify(list)).not.toContain(HIDDEN_WORD);
});

test("kind and world filter the places", async () => {
	expect(names(await getJson<TargetList>("/targets?kind=dojo"))).toEqual([
		["dojo", "Jax Beat"],
	]);
	expect(names(await getJson<TargetList>("/targets?world=dragonling"))).toEqual(
		[["rift", "Ceremonial Square"]]
	);
	expect(
		names(await getJson<TargetList>("/targets?kind=dojo&world=dragonling"))
	).toEqual([]);
	expect((await get("/targets?kind=area")).status).toBe(400);
	expect((await get("/targets?world=nowhere")).status).toBe(404);
});

test("an import without targets has no places, never an error", async () => {
	const old = await getJson<TargetList>(`/targets?version=${OLD}&kind=dojo`);
	expect(old).toEqual({ gameVersion: OLD, places: [] });
	const square = await getJson<TargetList>(`/targets?version=${OLD}`);
	expect(square.places[0]?.targets.at(-1)?.value).toBe(900);
});

test("a changed target shows in the record's history and in the version's changes", async () => {
	const { history } = await getJson<{ history: EntityHistory }>(
		"/entities/rift/ceremonial-square/history"
	);
	expect(
		history.entries.map((entry) => [entry.gameVersion, entry.type])
	).toEqual([[NEW, "changed"]]);
	expect(history.entries[0]?.fields).toEqual([
		{ after: 950, before: 900, path: "data.targets[2].value" },
	]);
	const { diff } = await getJson<{ diff: VersionDiff }>(`/diff/${NEW}`);
	const square = diff.changed.find((change) => change.key === "W01_SH_SQUARE");
	expect(square?.fields).toEqual([
		{ after: 950, before: 900, path: "data.targets[2].value" },
	]);
	const jax = diff.changed.find((change) => change.key === "W00_DG_DOJO_JAX");
	expect(jax?.fields?.map((field) => field.path)).toEqual(["data.targets"]);
});
