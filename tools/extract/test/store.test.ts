import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { latestVersion, resolveVersion } from "@mocodb/db/game-queries";
import {
	GameEntityModel,
	GameVersionModel,
	MapImageModel,
	UiArtModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { EntityKind } from "@mocodb/game-data/kinds";

import { otherVersionFiles } from "../src/import/art-store";
import type { ImportBuild } from "../src/import/build";
import { type DraftEntity, draftEntity } from "../src/import/entity-factory";
import { recomputeSeenVersions, storeVersion } from "../src/import/store";

/* Made-up records; the store is tested against a throwaway database. */

const FIRST = "1.9.0";
const SECOND = "1.10.0";

/* Undefined when MongoDB could not be reached; beforeAll then reports why. */
let database: TestDatabase | undefined;

const draft = (
	gameVersion: string,
	kind: EntityKind,
	key: string,
	released: boolean
): DraftEntity =>
	draftEntity({
		data: { areas: [] },
		gameVersion,
		key,
		kind,
		name: key.replaceAll("_", " "),
		release: { released, rule: released ? "fixture" : "hidden: fixture" },
	});

const build = (gameVersion: string, keys: string[]): ImportBuild => ({
	entities: [
		...keys.map((key) => draft(gameVersion, "weapon", key, true)),
		draft(gameVersion, "boss", "unfinished_boss", false),
	],
	images: new Map([[`scene_${gameVersion}`, new Uint8Array([1, 2, 3])]]),
});

const seen = async (key: string): Promise<string[]> => {
	const rows = await GameEntityModel.find({ key })
		.sort({ gameVersion: 1 })
		.lean();
	return rows.map(
		(row) =>
			`${row.gameVersion}: ${row.firstSeenVersion} to ${row.lastSeenVersion}`
	);
};

beforeAll(async () => {
	database = await connectTestDatabase("store");
	await Promise.all([
		GameEntityModel.init(),
		GameVersionModel.init(),
		MapImageModel.init(),
		UiArtModel.init(),
	]);
});

afterAll(async () => {
	await database?.close();
});

test("stores a version with its counts and hides nothing from the totals", async () => {
	const summary = await storeVersion(
		build(FIRST, ["old_sword", "steady_bow"]),
		FIRST,
		`${FIRST}.1`
	);
	expect(summary.counts).toEqual({ boss: 1, weapon: 2 });
	expect(summary.releasedCounts).toEqual({ weapon: 2 });
	expect(summary.images).toBe(1);
	const version = await GameVersionModel.findOne({ gameVersion: FIRST }).lean();
	expect(version?.contentVersion).toBe(`${FIRST}.1`);
	expect(version?.releasedCounts).toEqual({ weapon: 2 });
	const boss = await GameEntityModel.findOne({ key: "unfinished_boss" }).lean();
	expect(boss?.released).toBe(false);
});

test("importing a second version keeps the first and tracks first and last seen", async () => {
	await storeVersion(
		build(SECOND, ["steady_bow", "new_staff"]),
		SECOND,
		`${SECOND}.1`
	);
	expect(await GameVersionModel.countDocuments()).toBe(2);
	expect(await GameEntityModel.countDocuments({ gameVersion: FIRST })).toBe(3);
	expect(await GameEntityModel.countDocuments({ gameVersion: SECOND })).toBe(3);
	expect(await MapImageModel.countDocuments()).toBe(2);
	// 1.10.0 is newer than 1.9.0: versions compare by number, not as text.
	expect(await seen("steady_bow")).toEqual([
		`${SECOND}: ${FIRST} to ${SECOND}`,
		`${FIRST}: ${FIRST} to ${SECOND}`,
	]);
	expect(await seen("old_sword")).toEqual([`${FIRST}: ${FIRST} to ${FIRST}`]);
	expect(await seen("new_staff")).toEqual([
		`${SECOND}: ${SECOND} to ${SECOND}`,
	]);
});

test("importing the same version again replaces its records", async () => {
	await storeVersion(build(SECOND, ["new_staff"]), SECOND, `${SECOND}.2`);
	expect(await GameEntityModel.countDocuments({ gameVersion: SECOND })).toBe(2);
	expect(await GameEntityModel.countDocuments({ gameVersion: FIRST })).toBe(3);
	expect(await MapImageModel.countDocuments({ gameVersion: SECOND })).toBe(1);
	expect(await GameVersionModel.countDocuments()).toBe(2);
	expect(await seen("steady_bow")).toEqual([`${FIRST}: ${FIRST} to ${FIRST}`]);
});

test("art files of the other versions are known, so an import keeps them", async () => {
	const picture = (file: string) => ({
		files: { "256": file },
		height: 8,
		width: 8,
	});
	const withArt = (key: string, released: boolean, file: string) => ({
		...draft(FIRST, "weapon", key, released),
		art: { icon: picture(file) },
	});
	await storeVersion(
		{
			entities: [
				withArt("old_sword", true, "sword.webp"),
				withArt("cut_axe", false, "axe.webp"),
			],
			images: new Map(),
		},
		FIRST,
		`${FIRST}.3`,
		{
			ui: [
				{
					art: picture("glyph.webp"),
					group: "glyph",
					label: "Boss",
					name: "glyph-boss",
				},
			],
		}
	);
	/* Released records and UI art count; the hidden record's file does not. */
	expect([...(await otherVersionFiles(SECOND))].sort()).toEqual([
		"glyph.webp",
		"sword.webp",
	]);
	expect((await otherVersionFiles(FIRST)).size).toBe(0);
});

describe("staged import", () => {
	const THIRD = "1.11.0";
	const FOURTH = "1.12.0";
	const crash = () => {
		throw new Error("killed by the test");
	};

	test("a version whose import dies stays hidden, and the next run completes", async () => {
		await expect(
			storeVersion(build(THIRD, ["steady_bow"]), THIRD, `${THIRD}.1`, {
				hooks: { afterBatch: crash },
			})
		).rejects.toThrow("killed by the test");
		const staged = await GameVersionModel.findOne({
			gameVersion: THIRD,
		}).lean();
		expect(staged?.live).toBe(false);
		expect(await latestVersion()).toBe(SECOND);
		expect(await resolveVersion(THIRD)).toBeUndefined();
		/* Seen versions of the live records do not mention the hidden version. */
		expect(await seen("new_staff")).toEqual([
			`${SECOND}: ${SECOND} to ${SECOND}`,
		]);

		await storeVersion(build(THIRD, ["new_staff"]), THIRD, `${THIRD}.1`);
		expect(await latestVersion()).toBe(THIRD);
		expect(await GameEntityModel.countDocuments({ gameVersion: THIRD })).toBe(
			2
		);
		expect(await seen("new_staff")).toEqual([
			`${SECOND}: ${SECOND} to ${THIRD}`,
			`${THIRD}: ${SECOND} to ${THIRD}`,
		]);
	});

	test("a later run removes what an abandoned version left behind", async () => {
		await expect(
			storeVersion(build(FOURTH, ["late_lance"]), FOURTH, `${FOURTH}.1`, {
				hooks: { afterBatch: crash },
			})
		).rejects.toThrow();
		expect(await GameEntityModel.countDocuments({ gameVersion: FOURTH })).toBe(
			2
		);
		await storeVersion(build(THIRD, ["new_staff"]), THIRD, `${THIRD}.1`);
		expect(await GameEntityModel.countDocuments({ gameVersion: FOURTH })).toBe(
			0
		);
		expect(await GameVersionModel.exists({ gameVersion: FOURTH })).toBeNull();
	});

	test("a re-import of a live version keeps it live and replaces by key", async () => {
		const before = await GameEntityModel.findOne({
			gameVersion: THIRD,
			key: "new_staff",
		}).lean();
		await storeVersion(
			build(THIRD, ["new_staff", "fresh_axe"]),
			THIRD,
			`${THIRD}.2`
		);
		const after = await GameEntityModel.findOne({
			gameVersion: THIRD,
			key: "new_staff",
		}).lean();
		/* Replaced in place: the same document, never deleted and inserted. */
		expect(String(after?._id)).toBe(String(before?._id));
		expect(await GameEntityModel.countDocuments({ gameVersion: THIRD })).toBe(
			3
		);
		const version = await GameVersionModel.findOne({
			gameVersion: THIRD,
		}).lean();
		expect(version?.live).toBe(true);
		expect(version?.contentVersion).toBe(`${THIRD}.2`);
		expect(await recomputeSeenVersions()).toBe(0);
	});
});

test("a scene that moved from rift to dojo keeps its first seen version", async () => {
	const BEFORE = "1.20.0";
	const AFTER = "1.21.0";
	const scene = (gameVersion: string, kind: EntityKind): ImportBuild => ({
		entities: [draft(gameVersion, kind, "W00_SOLO_DG01", true)],
		images: new Map(),
	});
	await storeVersion(scene(BEFORE, "rift"), BEFORE, `${BEFORE}.1`);
	await storeVersion(scene(AFTER, "dojo"), AFTER, `${AFTER}.1`);
	expect(await seen("W00_SOLO_DG01")).toEqual([
		`${BEFORE}: ${BEFORE} to ${AFTER}`,
		`${AFTER}: ${BEFORE} to ${AFTER}`,
	]);
});
