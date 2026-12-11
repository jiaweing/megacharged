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
	SitemapEntry,
	VersionDiff,
} from "@mocodb/game-data/api";
import type { EntityRef, RiftData } from "@mocodb/game-data/entity";
import { Hono } from "hono";

import { createGameRoutes } from "../src/routes/game";
import { HIDDEN_WORD, seedChanges, shown, versionRow } from "./game-fixtures";

/*
 * Rifts and dojos are listed apart; a dojo's battle details pass the release
 * gate like any other data. Made-up records, nothing from the game.
 */

const OLD = "3.0.0";
const NEW = "3.1.0";
const GRUB: EntityRef = { key: "grub", kind: "monster" };
const HIDDEN_BOSS: EntityRef = { key: `${HIDDEN_WORD}_boss`, kind: "boss" };

const trainingData: RiftData = {
	bosses: [HIDDEN_BOSS],
	dungeonSet: 2,
	dungeonWinCondition: "KillAllMonsters",
	enemyModifiers: { boss: {}, large: {}, small: { healthIncreasePercent: 20 } },
	monsters: [GRUB],
	oneButtonDifficulty: 3,
	playerCount: 1,
	randomEvents: [
		{ chance: 2500, character: "Grub", name: "Grub", ref: GRUB },
		{
			chance: 500,
			character: "Secret",
			name: HIDDEN_WORD,
			ref: HIDDEN_BOSS,
		},
		{ character: "Luna", name: "Luna" },
	],
	scene: "training_hall",
	sceneType: "Dungeon",
	timeInSeconds: 60,
	worldType: "MocoGym",
};

const hiddenBoss = (version: string) => ({
	...shown(version, "boss", HIDDEN_BOSS.key, `${HIDDEN_WORD} boss`),
	released: false,
});

const OLD_RECORDS = [
	shown(OLD, "rift", "W00_SOLO_TRAINING", "Training Hall", { hash: "before" }),
	shown(OLD, "rift", "W01_DG_CAVE", "Dark Cave", { hash: "cave" }),
];
const NEW_RECORDS = [
	shown(NEW, "dojo", "W00_SOLO_TRAINING", "Training Hall", {
		data: trainingData,
		hash: "after",
	}),
	shown(NEW, "rift", "W01_DG_CAVE", "Dark Cave", { hash: "cave" }),
	shown(NEW, "monster", GRUB.key, "Grub"),
	hiddenBoss(NEW),
];

const app = new Hono().route("/api", createGameRoutes());
let database: TestDatabase | undefined;

const getJson = async <T>(path: string): Promise<T> => {
	const response = await app.request(`/api${path}`);
	expect(response.status).toBe(200);
	return (await response.json()) as T;
};

beforeAll(async () => {
	database = await connectTestDatabase("dojo");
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

test("rifts and dojos are listed apart", async () => {
	const rifts = await getJson<{ items: EntitySummary[] }>("/entities/rift");
	const dojos = await getJson<{ items: EntitySummary[] }>("/entities/dojo");
	expect(rifts.items.map((item) => item.key)).toEqual(["W01_DG_CAVE"]);
	expect(dojos.items.map((item) => [item.key, item.kind])).toEqual([
		["W00_SOLO_TRAINING", "dojo"],
	]);
});

test("a dojo's battle details reach the page, without hidden records", async () => {
	const { entity } = await getJson<{ entity: EntityDetail }>(
		"/entities/dojo/training-hall"
	);
	const data = entity.data as RiftData;
	expect(data).toMatchObject({
		dungeonSet: 2,
		dungeonWinCondition: "KillAllMonsters",
		oneButtonDifficulty: 3,
		playerCount: 1,
		timeInSeconds: 60,
	});
	expect(data.monsters).toEqual([GRUB]);
	expect(data.bosses).toEqual([]);
	expect(data.randomEvents).toEqual([
		{ chance: 2500, character: "Grub", name: "Grub", ref: GRUB },
		{ character: "Luna", name: "Luna" },
	]);
	expect(entity.linked).toMatchObject({ "monster:grub": { name: "Grub" } });
	expect(JSON.stringify(entity)).not.toContain(HIDDEN_WORD);
});

test("the old kind no longer finds a scene that moved", async () => {
	const response = await app.request("/api/entities/rift/training-hall");
	expect(response.status).toBe(404);
});

test("the patch diff shows a scene that moved from rift to dojo as changed", async () => {
	const { diff } = await getJson<{ diff: VersionDiff }>(`/diff/${NEW}`);
	expect(diff.changed.map((change) => [change.kind, change.key])).toEqual([
		["dojo", "W00_SOLO_TRAINING"],
	]);
	expect(diff.removed).toEqual([]);
	expect(diff.added.map((change) => change.kind)).toEqual(["monster"]);
});

test("search and the sitemap know the dojo kind", async () => {
	const { results } = await getJson<{ results: SearchResult[] }>(
		"/search?q=training"
	);
	expect(results.map((result) => [result.kind, result.kindLabel])).toEqual([
		["dojo", "Dojo"],
	]);
	const { entries } = await getJson<{ entries: SitemapEntry[] }>("/sitemap");
	expect(entries).toContainEqual({ kind: "dojo", slug: "training-hall" });
});

test("a dojo in a list goes by the still of its lead creature, never a hidden one", async () => {
	const still = {
		blur: "data:image/webp;base64,UklGRgAAAAA=",
		color: "#89d4e6",
		files: { "1x": `${"3".repeat(20)}.webp`, "2x": `${"4".repeat(20)}.webp` },
		height: 256,
		width: 256,
	};
	// The hidden boss comes first in the dojo's bosses, and has a still too.
	await GameEntityModel.updateMany(
		{ gameVersion: NEW, key: { $in: [GRUB.key, HIDDEN_BOSS.key] } },
		{ $set: { art: { still } } }
	);
	const dojos = await getJson<{ items: EntitySummary[] }>("/entities/dojo");
	const foe = dojos.items[0]?.foe;
	expect(foe).toMatchObject({ key: GRUB.key, kind: "monster", name: "Grub" });
	expect(foe?.still.urls["1x"]).toStartWith(
		`/api/art/still/monster/${foe?.slug}/1x.webp`
	);
	expect(JSON.stringify(dojos)).not.toContain(HIDDEN_WORD);

	const { results } = await getJson<{ results: SearchResult[] }>(
		"/search?q=training"
	);
	expect(results[0]?.foe?.key).toBe(GRUB.key);
	expect(JSON.stringify(results)).not.toContain(HIDDEN_WORD);

	const rifts = await getJson<{ items: EntitySummary[] }>("/entities/rift");
	expect(rifts.items.every((item) => item.foe === undefined)).toBe(true);
});
