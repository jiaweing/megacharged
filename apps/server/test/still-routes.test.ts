import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { GameEntityModel } from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { EntityDetail, EntitySummary } from "@mocodb/game-data/api";
import type { StoredArt } from "@mocodb/game-data/art";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { Hono } from "hono";

import { createArtRoutes } from "../src/routes/art";
import { createGameRoutes } from "../src/routes/game";
import {
	HIDDEN_WORD,
	NEW_VERSION,
	OLD_VERSION,
	seedGameFixtures,
} from "./game-fixtures";

/*
 * Model stills on top of the release-gate fixtures: lists carry the still
 * (both sizes, colour, blur) and the model URL a card turns live, the still
 * files go through the same gate and cache rules as every other picture.
 */

const name = (digit: string, extension = "webp") =>
	`${digit.repeat(20)}.${extension}`;
const FILES = {
	model: name("1", "glb"),
	oldOne: name("2"),
	one: name("3"),
	two: name("4"),
	wardenOne: name("5"),
	wardenTwo: name("6"),
};
const BYTES = new Uint8Array([82, 73, 70, 70, 9, 8, 7, 6]);
const BLUR = "data:image/webp;base64,UklGRgAAAAA=";

const still = (one: string, two: string) => ({
	blur: BLUR,
	color: "#89d4e6",
	files: { "1x": one, "2x": two },
	height: 256,
	width: 256,
});

const artDir = mkdtempSync(join(tmpdir(), "mocodb-still-routes-"));
const app = new Hono()
	.route("/api", createGameRoutes())
	.route("/api", createArtRoutes(artDir));
let database: TestDatabase | undefined;

const get = (path: string): Promise<Response> =>
	Promise.resolve(app.request(`/api${path}`));
const setArt = (
	gameVersion: string,
	kind: EntityKind,
	key: string,
	art: StoredArt
) => GameEntityModel.updateOne({ gameVersion, key, kind }, { $set: { art } });
const version = (file: string) => file.slice(0, 20);

beforeAll(async () => {
	database = await connectTestDatabase("stills");
	await seedGameFixtures();
	const model = { animated: true, bytes: 8, file: FILES.model };
	await Promise.all([
		setArt(NEW_VERSION, "monster", "meadow_grub", {
			model,
			still: still(FILES.one, FILES.two),
		}),
		setArt(OLD_VERSION, "monster", "meadow_grub", {
			model,
			still: still(FILES.oldOne, FILES.two),
		}),
		setArt(NEW_VERSION, "boss", `${HIDDEN_WORD}_warden`, {
			model,
			still: still(FILES.wardenOne, FILES.wardenTwo),
		}),
		// A record with art but no model keeps its 2D art only.
		setArt(NEW_VERSION, "weapon", "plain_blade", {
			icon: { files: { "256": name("7") }, height: 64, width: 64 },
		}),
	]);
	for (const file of Object.values(FILES)) {
		writeFileSync(join(artDir, file), BYTES);
	}
});

afterAll(async () => {
	await database?.close();
	rmSync(artDir, { force: true, recursive: true });
});

describe("stills in record responses", () => {
	test("a list item carries the still in both sizes and the model URL", async () => {
		const response = await get("/entities/monster");
		const { items } = (await response.json()) as { items: EntitySummary[] };
		expect(items[0]?.still).toEqual({
			blur: BLUR,
			color: "#89d4e6",
			height: 256,
			urls: {
				"1x": `/api/art/still/monster/meadow-grub/1x.webp?v=${version(FILES.one)}`,
				"2x": `/api/art/still/monster/meadow-grub/2x.webp?v=${version(FILES.two)}`,
			},
			width: 256,
		});
		expect(items[0]?.modelUrl).toBe(
			`/api/art/model/monster/meadow-grub.glb?v=${version(FILES.model)}`
		);
	});

	test("the record detail has the same still in its art", async () => {
		const response = await get("/entities/monster/meadow-grub");
		const { entity } = (await response.json()) as { entity: EntityDetail };
		const list = (await (await get("/entities/monster")).json()) as {
			items: EntitySummary[];
		};
		expect(entity.art?.still).toEqual(list.items[0]?.still as never);
		expect(entity.still).toEqual(list.items[0]?.still as never);
	});

	test("a record names a creature with its still, for the lists it shows", async () => {
		const { entity } = (await (
			await get("/entities/area/open-meadow")
		).json()) as { entity: EntityDetail };
		const list = (await (await get("/entities/monster")).json()) as {
			items: EntitySummary[];
		};
		const shown = list.items[0]?.still;
		expect(shown).toBeDefined();
		expect(entity.linked["monster:meadow_grub"]).toMatchObject({
			still: shown as never,
		});
		expect(entity.refs.find((ref) => ref.key === "meadow_grub")?.still).toEqual(
			shown as never
		);
	});

	test("a record without a model has no still and no model URL", async () => {
		const response = await get("/entities/weapon");
		const { items } = (await response.json()) as { items: EntitySummary[] };
		expect(items[0]?.iconUrl).toContain("/api/art/icon/weapon/plain-blade/");
		expect(items[0]?.still).toBeUndefined();
		expect(items[0]?.modelUrl).toBeUndefined();
	});

	test("an old version keeps its own still", async () => {
		const response = await get(`/entities/monster?version=${OLD_VERSION}`);
		const { items } = (await response.json()) as { items: EntitySummary[] };
		expect(items[0]?.still?.urls["1x"]).toContain(`v=${version(FILES.oldOne)}`);
	});
});

describe("still files", () => {
	test("both sizes are served as WebP, pinned with their version", async () => {
		for (const [size, file] of [
			["1x", FILES.one],
			["2x", FILES.two],
		] as const) {
			// biome-ignore lint/performance/noAwaitInLoops: two requests, order kept for readable failures
			const response = await get(
				`/art/still/monster/meadow-grub/${size}.webp?v=${version(file)}`
			);
			expect(response.status).toBe(200);
			expect(response.headers.get("content-type")).toBe("image/webp");
			expect(response.headers.get("cache-control")).toBe(
				"public, max-age=31536000, immutable"
			);
			expect(new Uint8Array(await response.arrayBuffer())).toEqual(BYTES);
		}
	});

	test("hidden records, other sizes and old versions are not found", async () => {
		const paths = [
			`/art/still/boss/${HIDDEN_WORD}-warden/1x.webp`,
			"/art/still/monster/meadow-grub/3x.webp",
			"/art/still/monster/meadow-grub/256.webp",
			"/art/still/weapon/plain-blade/1x.webp",
			"/art/still/monster/meadow-grub/1x.png",
		];
		for (const path of paths) {
			// biome-ignore lint/performance/noAwaitInLoops: sequential requests keep the failing path obvious
			expect({ path, status: (await get(path)).status }).toEqual({
				path,
				status: 404,
			});
		}
		// The old version's 1x file sits in the folder but is not the live one.
		const live = await get("/art/still/monster/meadow-grub/1x.webp");
		expect(new Uint8Array(await live.arrayBuffer())).toEqual(BYTES);
		expect(live.headers.get("cache-control")).toBe("public, max-age=86400");
	});
});
