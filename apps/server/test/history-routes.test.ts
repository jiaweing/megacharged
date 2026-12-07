import { afterAll, beforeAll, expect, test } from "bun:test";

import {
	GameEntityModel,
	GameVersionModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type {
	EntityDetail,
	EntityHistory,
	VersionDiff,
	VersionInfo,
} from "@mocodb/game-data/api";
import type { EntityRef, Stat } from "@mocodb/game-data/entity";
import type { GameEntityRecord } from "@mocodb/game-data/records";
import { Hono } from "hono";

import { createGameRoutes } from "../src/routes/game";
import { HIDDEN_WORD, seedChanges, shown, versionRow } from "./game-fixtures";

/*
 * The version history over three made-up versions. 3.10.0 is the newest; as
 * text it would sort before the others. Every unreleased record carries
 * HIDDEN_WORD so a leak shows up in any response body.
 */

const FIRST = "3.8.0";
const SECOND = "3.9.0";
const THIRD = "3.10.0";
const SECOND_DAY = "2026-02-03";

const damage = (value: number): Stat[] => [
	{ label: "Damage", source: "weapons.Damage", value },
];
const WARDEN: EntityRef = { key: `${HIDDEN_WORD}_warden`, kind: "boss" };
const MOLE: EntityRef = { key: "rock_mole", kind: "monster" };

const warden = (version: string): GameEntityRecord =>
	shown(version, "boss", WARDEN.key, `${HIDDEN_WORD} Warden`, {
		released: false,
	});
const bow = (version: string, value: number, refs: EntityRef[] = []) =>
	shown(version, "weapon", "long_bow", "Long Bow", {
		data: { areas: refs },
		stats: damage(value),
	});
const charm = (version: string) =>
	shown(version, "passive", "old_charm", "Old Charm");
const mole = (version: string, name = "Rock Mole") =>
	shown(version, "monster", MOLE.key, name);

const VERSIONS: [string, GameEntityRecord[]][] = [
	[
		FIRST,
		[
			bow(FIRST, 10),
			charm(FIRST),
			mole(FIRST),
			warden(FIRST),
			shown(FIRST, "gadget", "spark_trap", `${HIDDEN_WORD} Trap`, {
				released: false,
			}),
		],
	],
	[
		SECOND,
		[
			bow(SECOND, 12, [MOLE, WARDEN]),
			charm(SECOND),
			mole(SECOND),
			warden(SECOND),
			shown(SECOND, "gadget", "spark_trap", "Spark Trap"),
		],
	],
	[
		THIRD,
		[
			bow(THIRD, 12, [MOLE, WARDEN]),
			mole(THIRD, "Stone Mole"),
			warden(THIRD),
			shown(THIRD, "gadget", "spark_trap", "Spark Trap"),
		],
	],
];

const app = new Hono().route("/api", createGameRoutes());
let database: TestDatabase | undefined;

const get = (path: string): Promise<Response> =>
	Promise.resolve(app.request(`/api${path}`));

const getJson = async <T>(path: string): Promise<T> => {
	const response = await get(path);
	expect(response.status).toBe(200);
	return (await response.json()) as T;
};

const history = async (path: string): Promise<EntityHistory> =>
	(await getJson<{ history: EntityHistory }>(`/entities/${path}/history`))
		.history;

beforeAll(async () => {
	database = await connectTestDatabase("history");
	await Promise.all([GameEntityModel.init(), GameVersionModel.init()]);
	await GameEntityModel.insertMany(VERSIONS.flatMap(([, records]) => records));
	await GameVersionModel.insertMany(
		VERSIONS.map(([version, records]) => ({
			...versionRow(version, records),
			...(version === SECOND
				? { releasedAt: new Date(`${SECOND_DAY}T00:00:00Z`) }
				: {}),
		}))
	);
	await seedChanges(VERSIONS);
});

afterAll(async () => {
	await database?.close();
});

test("versions come newest first by number, with dates and change counts", async () => {
	const { versions } = await getJson<{ versions: VersionInfo[] }>("/versions");
	expect(
		versions.map((version) => [
			version.gameVersion,
			version.previousVersion,
			version.releasedAt,
			version.changes,
		])
	).toEqual([
		[THIRD, SECOND, undefined, { added: 0, changed: 1, removed: 1 }],
		[SECOND, FIRST, SECOND_DAY, { added: 1, changed: 1, removed: 0 }],
		[FIRST, undefined, undefined, undefined],
	]);
});

test("the diff carries field changes and names the records they link", async () => {
	const { diff } = await getJson<{ diff: VersionDiff }>(`/diff/${SECOND}`);
	expect(diff.releasedAt).toBe(SECOND_DAY);
	expect(diff.added.map((change) => change.name)).toEqual(["Spark Trap"]);
	expect(diff.changed[0]?.fields).toEqual([
		{ after: 12, before: 10, path: "stats.Damage" },
		{ after: MOLE, path: `data.areas[monster:${MOLE.key}]` },
	]);
	expect(diff.linked).toEqual({
		"monster:rock_mole": { ...MOLE, name: "Rock Mole", slug: "rock-mole" },
	});
});

test("a changed record lists each version it changed in, newest first", async () => {
	const body = await history("weapon/long-bow");
	expect(body).toMatchObject({
		firstVersion: FIRST,
		key: "long_bow",
		kind: "weapon",
		name: "Long Bow",
		sinceOrEarlier: true,
	});
	expect(body.removedInVersion).toBeUndefined();
	expect(
		body.entries.map((entry) => [
			entry.gameVersion,
			entry.type,
			entry.releasedAt,
		])
	).toEqual([[SECOND, "changed", SECOND_DAY]]);
});

test("an added record starts at the version it was released in", async () => {
	const body = await history("gadget/spark-trap");
	expect(body.firstVersion).toBe(SECOND);
	expect(body.sinceOrEarlier).toBe(false);
	expect(body.entries.map((entry) => [entry.gameVersion, entry.type])).toEqual([
		[SECOND, "added"],
	]);
});

test("a removed record says when it left and keeps its page", async () => {
	const body = await history("passive/old-charm");
	expect(body.removedInVersion).toBe(THIRD);
	expect(body.entries.map((entry) => [entry.gameVersion, entry.type])).toEqual([
		[THIRD, "removed"],
	]);
	const { entity } = await getJson<{ entity: EntityDetail }>(
		"/entities/passive/old-charm"
	);
	expect(entity.gameVersion).toBe(SECOND);
	expect(entity.removedInVersion).toBe(THIRD);
	expect(entity.iconUrl).toBeUndefined();
	const pinned = await get(`/entities/passive/old-charm?version=${THIRD}`);
	expect(pinned.status).toBe(404);
});

test("an old slug of a renamed record answers with its current page", async () => {
	const { entity } = await getJson<{ entity: EntityDetail }>(
		"/entities/monster/rock-mole"
	);
	expect([entity.name, entity.slug, entity.gameVersion]).toEqual([
		"Stone Mole",
		"stone-mole",
		THIRD,
	]);
	expect(entity.removedInVersion).toBeUndefined();
	const body = await history("monster/rock-mole");
	expect(body.name).toBe("Stone Mole");
	expect(body.entries[0]?.fields).toEqual([
		{ after: "Stone Mole", before: "Rock Mole", path: "name" },
		{
			after: "Stone Mole description",
			before: "Rock Mole description",
			path: "description",
		},
	]);
});

test("history routes answer 404 like their siblings and set the cache", async () => {
	const statuses = await Promise.all(
		[
			"/entities/nonsense/long-bow/history",
			"/entities/weapon/no-such-thing/history",
			`/entities/boss/${HIDDEN_WORD}-warden/history`,
			`/entities/gadget/${HIDDEN_WORD}-trap/history`,
		].map(async (path) => (await get(path)).status)
	);
	expect(statuses).toEqual([404, 404, 404, 404]);
	const ok = await get("/entities/weapon/long-bow/history");
	expect(ok.headers.get("Cache-Control")).toBe("public, max-age=300");
});

test("no history response mentions an unreleased record", async () => {
	const paths = [
		"/versions",
		`/diff/${SECOND}`,
		`/diff/${THIRD}`,
		"/entities/weapon/long-bow/history",
		"/entities/gadget/spark-trap/history",
		"/entities/passive/old-charm/history",
		"/entities/passive/old-charm",
		"/entities/monster/rock-mole/history",
	];
	const bodies = await Promise.all(
		paths.map(async (path) => (await get(path)).text())
	);
	expect(
		bodies.map((body, index) => `${paths[index]} ${body.includes(HIDDEN_WORD)}`)
	).toEqual(paths.map((path) => `${path} false`));
});
