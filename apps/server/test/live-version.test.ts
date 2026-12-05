import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
	GameEntityModel,
	GameVersionModel,
	MapImageModel,
	UiArtModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { GameEntityRecord } from "@mocodb/game-data/records";
import { Hono } from "hono";

import { createArtRoutes } from "../src/routes/art";
import { createGameRoutes } from "../src/routes/game";
import {
	NEW_RECORDS,
	NEW_VERSION,
	RELEASED_MAP_PNG,
	seedGameFixtures,
	shown,
	versionRow,
} from "./game-fixtures";

/*
 * Rule 3 of the update job: a version whose import has not finished
 * (`live: false`) is invisible on every route, even though it is the newest
 * and asked for by name. Every staged record carries STAGED_WORD.
 */

const STAGED_VERSION = "1.2.0";
const STAGED_WORD = "zzstaged";
const STAGED = new RegExp(STAGED_WORD, "i");
const ART_FILE = `${"c".repeat(20)}.webp`;
const STAGED_PNG = new Uint8Array([137, 80, 78, 71, 7, 7, 7, 7]);

const picture = { files: { "64": ART_FILE }, height: 64, width: 64 };

const staged: GameEntityRecord[] = [
	...NEW_RECORDS.map((record) => ({
		...record,
		art: { cover: { files: { "640": ART_FILE }, height: 64, width: 64 } },
		gameVersion: STAGED_VERSION,
		name: `${record.name} ${STAGED_WORD}`,
		searchText: `${record.searchText} ${STAGED_WORD}`,
	})),
	shown(STAGED_VERSION, "weapon", "staged_bow", `Bow ${STAGED_WORD}`),
];

const artDir = mkdtempSync(join(tmpdir(), "mocodb-live-version-"));
const app = new Hono()
	.route("/api", createGameRoutes())
	.route("/api", createArtRoutes(artDir));
let database: TestDatabase | undefined;

const get = (path: string): Promise<Response> =>
	Promise.resolve(app.request(`/api${path}`));

beforeAll(async () => {
	database = await connectTestDatabase("live");
	await seedGameFixtures();
	await UiArtModel.init();
	await GameEntityModel.insertMany(staged);
	await GameVersionModel.create({
		...versionRow(STAGED_VERSION, staged),
		live: false,
	});
	await MapImageModel.create({
		gameVersion: STAGED_VERSION,
		png: Buffer.from(STAGED_PNG),
		scene: "open_meadow",
	});
	await UiArtModel.create({
		art: picture,
		gameVersion: STAGED_VERSION,
		group: "glyph",
		label: `Glyph ${STAGED_WORD}`,
		name: "glyph-staged",
	});
	writeFileSync(join(artDir, ART_FILE), new Uint8Array([1, 2, 3]));
});

afterAll(async () => {
	await database?.close();
	rmSync(artDir, { force: true, recursive: true });
});

const JSON_ROUTES = [
	"/versions",
	"/entities/weapon",
	"/entities/area",
	"/entities/area/open-meadow",
	"/entities/monster/meadow-grub",
	"/search?q=bow",
	"/search?q=meadow",
	"/sitemap",
	"/markers/area/open-meadow",
	"/spawns/monster/meadow-grub",
	"/art/ui",
	"/status",
];

describe("a version that is not live", () => {
	test.each(JSON_ROUTES)("is not in %s", async (path) => {
		const response = await get(path);
		expect(await response.text()).not.toMatch(STAGED);
	});

	test("is not found by a search for its own words", async () => {
		const body = (await (await get(`/search?q=${STAGED_WORD}`)).json()) as {
			results: unknown[];
		};
		expect(body.results).toEqual([]);
	});

	test("is not the latest version", async () => {
		const body = (await (await get("/versions")).json()) as {
			latest: string;
		};
		expect(body.latest).toBe(NEW_VERSION);
	});

	test.each([
		`/entities/weapon?version=${STAGED_VERSION}`,
		`/entities/weapon/staged-bow-zzstaged?version=${STAGED_VERSION}`,
		`/entities/area/open-meadow?version=${STAGED_VERSION}`,
		`/diff/${STAGED_VERSION}`,
		"/entities/weapon/bow-zzstaged",
	])("cannot be asked for by name: %s", async (path) => {
		const response = await get(path);
		const text = await response.text();
		expect(text).not.toMatch(STAGED);
		if (response.status === 200) {
			expect(JSON.parse(text)).toEqual({ items: [] });
		} else {
			expect(response.status).toBe(404);
		}
	});

	test("its map image and art are not served", async () => {
		const map = await get("/maps/area/open-meadow.png");
		expect(new Uint8Array(await map.arrayBuffer())).toEqual(RELEASED_MAP_PNG);
		expect((await get("/art/ui/glyph-staged/64.webp")).status).toBe(404);
		expect((await get("/art/cover/area/open-meadow/640.webp")).status).toBe(
			404
		);
	});

	test("becomes visible with the one write that marks it live", async () => {
		await GameVersionModel.updateOne(
			{ gameVersion: STAGED_VERSION },
			{ $set: { live: true } }
		);
		const body = (await (await get("/versions")).json()) as {
			latest: string;
		};
		expect(body.latest).toBe(STAGED_VERSION);
		expect(await (await get("/entities/weapon")).text()).toMatch(STAGED);
		await GameVersionModel.updateOne(
			{ gameVersion: STAGED_VERSION },
			{ $set: { live: false } }
		);
	});
});
