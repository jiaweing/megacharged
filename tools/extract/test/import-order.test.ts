import { afterAll, beforeAll, expect, test } from "bun:test";
import {
	GameChangeModel,
	GameEntityModel,
	GameVersionModel,
	MapImageModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { EntityRef, Stat } from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";

import type { ImportBuild } from "../src/import/build";
import { type DraftEntity, draftEntity } from "../src/import/entity-factory";
import { storeVersion } from "../src/import/store";

/*
 * Made-up records in three versions, imported in every order: the stored
 * records, versions and change records must come out the same each time.
 * 1.10.0 is the newest; as text it would sort before 1.8.0 and 1.9.0.
 */

const OLDEST = "1.8.0";
const MIDDLE = "1.9.0";
const NEWEST = "1.10.0";
const VERSIONS = [OLDEST, MIDDLE, NEWEST] as const;
type Version = (typeof VERSIONS)[number];

let database: TestDatabase | undefined;

interface FixtureRecord {
	key: string;
	kind: EntityKind;
	name?: string;
	refs?: EntityRef[];
	released: boolean;
	stats?: Stat[];
}

const damage = (value: number): Stat[] => [
	{ label: "Damage", source: "weapons.Damage", value },
];
const grub: EntityRef = { key: "grub", kind: "monster" };
const secret: EntityRef = { key: "secret_warden", kind: "boss" };

/** What each version holds; a missing record is not in that version at all. */
const CONTENT: Record<Version, FixtureRecord[]> = {
	[OLDEST]: [
		{ key: "sword", kind: "weapon", released: true, stats: damage(10) },
		{ key: "bow", kind: "weapon", released: true },
		{ key: "staff", kind: "weapon", name: "Staff", released: true },
		{ key: "late_gadget", kind: "gadget", released: false },
		{ key: "charm", kind: "passive", released: true },
		{ key: "secret_warden", kind: "boss", released: false },
		{ key: "meadow", kind: "area", refs: [secret], released: true },
		{ key: "rat", kind: "monster", released: true },
	],
	[MIDDLE]: [
		{ key: "sword", kind: "weapon", released: true, stats: damage(10) },
		{ key: "bow", kind: "weapon", released: true },
		{ key: "staff", kind: "weapon", name: "Oak Staff", released: true },
		{ key: "late_gadget", kind: "gadget", released: true },
		{ key: "charm", kind: "passive", released: false },
		{
			key: "secret_warden",
			kind: "boss",
			released: false,
			stats: damage(99),
		},
		{ key: "meadow", kind: "area", refs: [secret], released: true },
		{ key: "rat", kind: "monster", released: true },
	],
	[NEWEST]: [
		{ key: "sword", kind: "weapon", released: true, stats: damage(12) },
		{ key: "staff", kind: "weapon", name: "Oak Staff", released: true },
		{ key: "late_gadget", kind: "gadget", released: true },
		{ key: "charm", kind: "passive", released: true },
		{ key: "grub", kind: "monster", released: true },
		{ key: "secret_warden", kind: "boss", released: false },
		{ key: "meadow", kind: "area", refs: [secret, grub], released: true },
		{ key: "rat", kind: "monster", released: true },
	],
};

const toDraft = (gameVersion: string, record: FixtureRecord): DraftEntity =>
	draftEntity({
		data: { areas: record.refs ?? [] },
		gameVersion,
		key: record.key,
		kind: record.kind,
		name: record.name ?? record.key.replaceAll("_", " "),
		refs: record.refs,
		release: {
			released: record.released,
			rule: record.released ? "fixture" : "hidden: fixture",
		},
		stats: record.stats,
	});

const build = (gameVersion: Version): ImportBuild => ({
	entities: CONTENT[gameVersion].map((record) => toDraft(gameVersion, record)),
	images: new Map([[`scene_${gameVersion}`, new Uint8Array([1, 2, 3])]]),
});

const importVersion = (gameVersion: Version) =>
	storeVersion(build(gameVersion), gameVersion, `${gameVersion}.1`);

/** Imports versions one after another, as the import tool is run. */
async function importInOrder(order: readonly Version[]): Promise<void> {
	for (const version of order) {
		// biome-ignore lint/performance/noAwaitInLoops: each import must see the versions stored before it, as the tool does
		await importVersion(version);
	}
}

const permutations = <T>(items: readonly T[]): T[][] =>
	items.length <= 1
		? [[...items]]
		: items.flatMap((item, index) =>
				permutations(items.filter((_, other) => other !== index)).map(
					(rest) => [item, ...rest]
				)
			);

const IGNORED = new Set(["_id", "__v", "importedAt"]);

/** A document without its id and import time, as plain sorted JSON. */
const plain = (doc: object): string =>
	JSON.stringify(
		Object.fromEntries(
			Object.entries(doc)
				.filter(([key]) => !IGNORED.has(key))
				.sort(([a], [b]) => a.localeCompare(b))
		)
	);

/** Every stored document of the three collections, in one fixed order. */
async function snapshot(): Promise<Record<string, string[]>> {
	const [entities, versions, changes] = await Promise.all([
		GameEntityModel.find().lean(),
		GameVersionModel.find().lean(),
		GameChangeModel.find().lean(),
	]);
	return {
		changes: changes.map(plain).sort(),
		entities: entities.map(plain).sort(),
		versions: versions.map(plain).sort(),
	};
}

async function clear(): Promise<void> {
	await Promise.all([
		GameChangeModel.deleteMany({}),
		GameEntityModel.deleteMany({}),
		GameVersionModel.deleteMany({}),
		MapImageModel.deleteMany({}),
	]);
}

beforeAll(async () => {
	database = await connectTestDatabase("import_order");
	await Promise.all([
		GameChangeModel.init(),
		GameEntityModel.init(),
		GameVersionModel.init(),
		MapImageModel.init(),
	]);
});

afterAll(async () => {
	await database?.close();
});

test("every import order gives the same records, versions and changes", async () => {
	const results: { order: string; state: Record<string, string[]> }[] = [];
	for (const order of permutations(VERSIONS)) {
		// biome-ignore lint/performance/noAwaitInLoops: each order starts from an empty database
		await clear();
		await importInOrder(order);
		results.push({ order: order.join(" "), state: await snapshot() });
	}
	expect(results).toHaveLength(6);
	const [first, ...rest] = results;
	for (const result of rest) {
		expect({ order: result.order, state: result.state }).toEqual({
			order: result.order,
			state: first?.state ?? {},
		});
	}
});

test("the changes follow version numbers and never name a hidden record", async () => {
	await clear();
	await importInOrder([NEWEST, OLDEST, MIDDLE]);
	const changes = await GameChangeModel.find()
		.sort([
			["gameVersion", 1],
			["kind", 1],
			["key", 1],
		])
		.lean();
	const rows = changes.map((change) => [
		change.gameVersion,
		change.previousVersion,
		change.type,
		`${change.kind}:${change.key}`,
		change.fields,
	]);
	expect(rows).toEqual([
		[
			NEWEST,
			MIDDLE,
			"changed",
			"area:meadow",
			[
				{ after: grub, path: "data.areas[monster:grub]" },
				{ after: grub, path: "refs[monster:grub]" },
			],
		],
		[NEWEST, MIDDLE, "added", "monster:grub", []],
		[NEWEST, MIDDLE, "added", "passive:charm", []],
		[NEWEST, MIDDLE, "removed", "weapon:bow", []],
		[
			NEWEST,
			MIDDLE,
			"changed",
			"weapon:sword",
			[{ after: 12, before: 10, path: "stats.Damage" }],
		],
		[MIDDLE, OLDEST, "added", "gadget:late_gadget", []],
		[MIDDLE, OLDEST, "removed", "passive:charm", []],
		[
			MIDDLE,
			OLDEST,
			"changed",
			"weapon:staff",
			[{ after: "Oak Staff", before: "Staff", path: "name" }],
		],
	]);
	expect(JSON.stringify(changes)).not.toContain("secret");
	const bow = changes.find((change) => change.key === "bow");
	expect(bow?.slug).toBe("bow");
});

test("importing a version again changes nothing", async () => {
	await clear();
	await importInOrder(VERSIONS);
	const before = await snapshot();
	await importInOrder(VERSIONS);
	expect(await snapshot()).toEqual(before);
});

test("a release day is stored, and a re-import without one keeps it", async () => {
	await clear();
	const day = new Date("2026-11-17T00:00:00Z");
	await storeVersion(build(MIDDLE), MIDDLE, `${MIDDLE}.1`, { releasedAt: day });
	await importVersion(MIDDLE);
	const stored = await GameVersionModel.findOne({ gameVersion: MIDDLE }).lean();
	expect(stored?.releasedAt?.toISOString()).toBe(day.toISOString());
});
