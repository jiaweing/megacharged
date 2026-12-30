import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
	GameEntityModel,
	GameVersionModel,
	UiArtModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type {
	AreaMarkers,
	EntityDetail,
	EntitySummary,
	SpawnArea,
	VersionDiff,
} from "@mocodb/game-data/api";
import type { StoredArt, UiArtItem } from "@mocodb/game-data/art";
import type { AreaData } from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { Hono } from "hono";

import { createArtRoutes } from "../src/routes/art";
import { createGameRoutes } from "../src/routes/game";
import {
	HIDDEN_WORD,
	NEW_VERSION,
	OLD_VERSION,
	seedGameFixtures,
	shown,
	versionRow,
} from "./game-fixtures";

/*
 * The art API on top of the release-gate fixtures: pictures of released
 * records are served with cache headers, also of records that are only in an
 * older version; pictures of hidden records are not, even when their files sit
 * in the art folder.
 */

/** Content-hash style names (20 hex digits), one per made-up picture. */
const name = (digit: string) => `${digit.repeat(20)}.webp`;
const FILES = {
	charm: name("b"),
	charmFirst: name("c"),
	charmStaged: name("d"),
	coin: name("1"),
	glyph: name("2"),
	grub96: name("3"),
	grub256: name("4"),
	map: name("5"),
	meadow640: name("6"),
	missing: name("a"),
	oldGlyph: name("7"),
	oldGrub: name("8"),
	renamed: name("e"),
	ring: name("f"),
	warden: name("9"),
};
const BYTES = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]);

const square = (files: Record<string, string>) => ({
	files,
	height: 64,
	width: 64,
});
const PALETTE = {
	edge: "#202020",
	ground: "#808080",
	passage: "#4060a0",
	shade: "#101010",
};

const artDir = mkdtempSync(join(tmpdir(), "mocodb-art-routes-"));
const app = new Hono()
	.route("/api", createGameRoutes())
	.route("/api", createArtRoutes(artDir));
let database: TestDatabase | undefined;

const get = (path: string): Promise<Response> =>
	Promise.resolve(app.request(`/api${path}`));
const getJson = async <T>(path: string): Promise<T> => {
	const response = await get(path);
	expect(response.status).toBe(200);
	return (await response.json()) as T;
};
const setArt = (
	gameVersion: string,
	kind: EntityKind,
	key: string,
	art: StoredArt
) => GameEntityModel.updateOne({ gameVersion, key, kind }, { $set: { art } });

beforeAll(async () => {
	database = await connectTestDatabase("art");
	await seedGameFixtures();
	await UiArtModel.init();
	const grubKey = "meadow_grub";
	await Promise.all([
		setArt(NEW_VERSION, "monster", grubKey, {
			icon: square({ "96": FILES.grub96, "256": FILES.grub256 }),
		}),
		setArt(OLD_VERSION, "monster", grubKey, {
			icon: square({ "256": FILES.oldGrub }),
		}),
		setArt(NEW_VERSION, "area", "open_meadow", {
			cover: { files: { "640": FILES.meadow640 }, height: 300, width: 640 },
			map: {
				files: { full: FILES.map },
				height: 64,
				palette: PALETTE,
				pixelsPerTile: 16,
				width: 64,
			},
		}),
		setArt(NEW_VERSION, "boss", `${HIDDEN_WORD}_warden`, {
			icon: square({ "256": FILES.warden }),
		}),
		UiArtModel.insertMany([
			{
				art: square({ "64": FILES.glyph }),
				gameVersion: NEW_VERSION,
				group: "glyph",
				label: "Teleport",
				name: "glyph-teleport",
			},
			{
				art: square({ "64": FILES.coin }),
				gameVersion: NEW_VERSION,
				group: "currency",
				label: "Coins",
				name: "currency-coin",
			},
			{
				art: square({ "64": FILES.oldGlyph }),
				gameVersion: OLD_VERSION,
				group: "glyph",
				label: "Old",
				name: "glyph-old",
			},
		]),
	]);
	for (const [key, file] of Object.entries(FILES)) {
		if (key !== "missing") {
			writeFileSync(join(artDir, file), BYTES);
		}
	}
});

afterAll(async () => {
	await database?.close();
	rmSync(artDir, { force: true, recursive: true });
});

const version = (file: string) => file.slice(0, 20);

describe("record pictures", () => {
	test("a released icon is served, pinned for a year with its version", async () => {
		const response = await get(
			`/art/icon/monster/meadow-grub/256.webp?v=${version(FILES.grub256)}`
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe("image/webp");
		expect(response.headers.get("cache-control")).toBe(
			"public, max-age=31536000, immutable"
		);
		expect(new Uint8Array(await response.arrayBuffer())).toEqual(BYTES);
	});

	test("without the current version the picture is cached for a day", async () => {
		for (const query of ["", `?v=${version(FILES.oldGrub)}`]) {
			// biome-ignore lint/performance/noAwaitInLoops: two requests, order kept for readable failures
			const response = await get(
				`/art/icon/monster/meadow-grub/96.webp${query}`
			);
			expect(response.status).toBe(200);
			expect(response.headers.get("cache-control")).toBe(
				"public, max-age=86400"
			);
		}
	});

	test("covers and map bases go through the same gate", async () => {
		expect((await get("/art/cover/area/open-meadow/640.webp")).status).toBe(
			200
		);
		expect((await get("/art/map/area/open-meadow.webp")).status).toBe(200);
	});

	test("hidden records, unknown sizes, kinds and roles are not found", async () => {
		const paths = [
			`/art/icon/boss/${HIDDEN_WORD}-warden/256.webp`,
			"/art/icon/monster/meadow-grub/512.webp",
			"/art/icon/monster/meadow-grub/256.png",
			"/art/icon/dragon/meadow-grub/256.webp",
			"/art/map/area/open-meadow/full.webp",
			"/art/cover/monster/meadow-grub/640.webp",
			"/art/map/monster/meadow-grub.webp",
		];
		for (const path of paths) {
			// biome-ignore lint/performance/noAwaitInLoops: sequential requests keep the failing path obvious
			expect({ path, status: (await get(path)).status }).toEqual({
				path,
				status: 404,
			});
		}
	});

	test("a server without an art folder starts and finds no picture", async () => {
		const bare = new Hono().route("/api", createArtRoutes(undefined));
		const picture = await bare.request(
			"/api/art/icon/monster/meadow-grub/256.webp"
		);
		expect(picture.status).toBe(404);
		expect((await bare.request("/api/art/ui")).status).toBe(200);
	});

	test("a picture whose file is missing is not found", async () => {
		await setArt(NEW_VERSION, "weapon", "plain_blade", {
			icon: square({ "256": FILES.missing }),
		});
		expect((await get("/art/icon/weapon/plain-blade/256.webp")).status).toBe(
			404
		);
	});
});

/** The version before OLD_VERSION, and one that is stored but not live. */
const FIRST_VERSION = "0.9.0";
const STAGED_VERSION = "1.0.5";

describe("pictures of records from older versions", () => {
	const wardenKey = `${HIDDEN_WORD}_warden`;

	beforeAll(async () => {
		const first = [shown(FIRST_VERSION, "passive", "old_charm", "Old Charm")];
		const staged = [shown(STAGED_VERSION, "passive", "old_charm", "Old Charm")];
		await GameEntityModel.insertMany([
			...first,
			...staged,
			shown(OLD_VERSION, "weapon", "renamed_blade", "Brass Blade"),
			shown(NEW_VERSION, "weapon", "renamed_blade", "Steel Blade"),
			shown(OLD_VERSION, "boss", wardenKey, `${HIDDEN_WORD} warden`),
		]);
		await GameVersionModel.insertMany([
			versionRow(FIRST_VERSION, first),
			{ ...versionRow(STAGED_VERSION, staged), live: false },
		]);
		const art = (file: string) => ({
			icon: square({ "96": file, "256": file }),
		});
		await Promise.all([
			setArt(FIRST_VERSION, "passive", "old_charm", art(FILES.charmFirst)),
			setArt(OLD_VERSION, "passive", "old_charm", art(FILES.charm)),
			setArt(STAGED_VERSION, "passive", "old_charm", art(FILES.charmStaged)),
			setArt(OLD_VERSION, "weapon", "renamed_blade", art(FILES.renamed)),
			setArt(OLD_VERSION, "upgradeCore", "faded_ring", art(FILES.ring)),
			setArt(OLD_VERSION, "boss", wardenKey, art(FILES.warden)),
		]);
	});

	/** Status of an icon, and whether the file asked for is the one served. */
	const askIcon = async (path: string, file: string) => {
		const response = await get(`/art/icon/${path}/96.webp?v=${version(file)}`);
		const cache = response.headers.get("cache-control");
		return {
			same: cache?.includes("immutable") ?? false,
			status: response.status,
		};
	};

	test("a record gone from the game keeps its last live picture", async () => {
		expect(await askIcon("passive/old-charm", FILES.charm)).toEqual({
			same: true,
			status: 200,
		});
		for (const other of [FILES.charmFirst, FILES.charmStaged]) {
			// biome-ignore lint/performance/noAwaitInLoops: two requests, order kept for readable failures
			expect(await askIcon("passive/old-charm", other)).toEqual({
				same: false,
				status: 200,
			});
		}
	});

	test("a renamed record keeps the picture of its old name", async () => {
		expect(await askIcon("weapon/brass-blade", FILES.renamed)).toEqual({
			same: true,
			status: 200,
		});
	});

	test("a record the latest version hides stays hidden", async () => {
		const answer = await askIcon(`boss/${HIDDEN_WORD}-warden`, FILES.warden);
		expect(answer.status).toBe(404);
	});

	test("a record hidden under a new name is hidden under its old one", async () => {
		const answer = await askIcon("upgradeCore/faded-ring", FILES.ring);
		expect(answer.status).toBe(404);
	});

	test("a version's changes name only pictures that are served", async () => {
		const { diff } = await getJson<{ diff: VersionDiff }>(
			`/diff/${NEW_VERSION}`
		);
		const icons = new Map(
			diff.removed.map((change) => [change.slug, change.iconUrl])
		);
		expect(icons.has("faded-ring")).toBe(true);
		expect(icons.get("faded-ring")).toBeUndefined();
		const charm = icons.get("old-charm");
		expect(charm).toContain(`v=${version(FILES.charm)}`);
		const response = await app.request(charm ?? "");
		expect(response.status).toBe(200);
	});
});

describe("art in record responses", () => {
	test("lists and details carry icon URLs that point at the art API", async () => {
		const { items } = await getJson<{ items: EntitySummary[] }>(
			"/entities/monster"
		);
		expect(items[0]?.iconUrl).toBe(
			`/api/art/icon/monster/meadow-grub/256.webp?v=${version(FILES.grub256)}`
		);
		const { entity } = await getJson<{ entity: EntityDetail }>(
			"/entities/area/open-meadow"
		);
		expect(entity.coverUrl).toContain(
			"/api/art/cover/area/open-meadow/640.webp"
		);
		expect(entity.art?.map).toMatchObject({
			palette: PALETTE,
			pixelsPerTile: 16,
			url: `/api/art/map/area/open-meadow.webp?v=${version(FILES.map)}`,
		});
		expect(entity.mapArtUrl).toBe(entity.art?.map?.url as string);
		const grubRef = entity.refs.find((ref) => ref.key === "meadow_grub");
		expect(grubRef?.iconUrl).toBe(items[0]?.iconUrl as string);
		const grub = await getJson<{ entity: EntityDetail }>(
			"/entities/monster/meadow-grub"
		);
		expect(grub.entity.iconUrl).toBe(items[0]?.iconUrl as string);
		expect(grub.entity.mapArtUrl).toBeUndefined();
	});

	test("an old version keeps its own icon URL", async () => {
		const { items } = await getJson<{ items: EntitySummary[] }>(
			`/entities/monster?version=${OLD_VERSION}`
		);
		expect(items[0]?.iconUrl).toContain(`v=${version(FILES.oldGrub)}`);
	});
});

describe("UI art", () => {
	test("the list holds the latest version's glyphs and currencies", async () => {
		const response = await get("/art/ui");
		expect(response.headers.get("cache-control")).toBe("public, max-age=300");
		const { items } = (await response.json()) as { items: UiArtItem[] };
		expect(items.map((item) => [item.group, item.name, item.label])).toEqual([
			["currency", "currency-coin", "Coins"],
			["glyph", "glyph-teleport", "Teleport"],
		]);
		expect(items[1]?.urls["64"]).toBe(
			`/api/art/ui/glyph-teleport/64.webp?v=${version(FILES.glyph)}`
		);
	});

	test("files are served by name and size, old names are gone", async () => {
		expect((await get("/art/ui/glyph-teleport/64.webp")).status).toBe(200);
		expect((await get("/art/ui/glyph-teleport/128.webp")).status).toBe(404);
		expect((await get("/art/ui/glyph-old/64.webp")).status).toBe(404);
	});
});

describe("map endpoints", () => {
	test("area markers are light and never name a hidden record", async () => {
		const response = await get("/markers/area/open-meadow");
		const text = await response.text();
		expect(response.status).toBe(200);
		expect(text).not.toMatch(new RegExp(HIDDEN_WORD, "i"));
		const body = JSON.parse(text) as AreaMarkers;
		expect(body).toMatchObject({ height: 4, pixelsPerTile: 16, width: 4 });
		expect(body.markers).toEqual([
			{
				id: "z0",
				label: "Meadow Grub",
				layer: "monster",
				ref: expect.objectContaining({
					iconUrl: expect.stringContaining("/api/art/icon/monster/"),
					key: "meadow_grub",
					slug: "meadow-grub",
				}),
				x: 1,
				y: 1,
			},
			{
				id: "z2",
				label: "Meadow Grub",
				layer: "monster",
				ref: expect.objectContaining({ key: "meadow_grub" }),
				unplaced: true,
				x: 0.5,
				y: 0.5,
			},
		]);
		// Zones come in their light form; one about a hidden questline is gone.
		expect(body.zones).toEqual([
			{
				center: { x: 1, y: 1 },
				id: "fog1",
				kind: "chaosFog",
				label: "Chaos Fog 1",
				marker: "e1",
				rings: [[0, 0, 2, 0, 2, 2, 0, 2]],
				room: 1,
			},
		]);
	});

	test("the area record serves its zones whole, with rule and stats", async () => {
		const response = await get("/entities/area/open-meadow");
		const text = await response.text();
		expect(text).not.toMatch(new RegExp(HIDDEN_WORD, "i"));
		const { entity } = JSON.parse(text) as { entity: EntityDetail };
		const zones = (entity.data as AreaData).map?.zones ?? [];
		expect(zones.map((zone) => zone.id)).toEqual(["fog1"]);
		expect(zones[0]).toMatchObject({
			rule: { message: "Follow the main quest first", unblockedBy: [2, 3, 0] },
			stats: [{ label: "Energy cost", value: 5 }],
			tiles: 4,
		});
	});

	test("spawn areas count placed markers; unplaced ones only apart", async () => {
		const response = await get("/spawns/monster/meadow-grub");
		const text = await response.text();
		expect(text).not.toMatch(new RegExp(HIDDEN_WORD, "i"));
		const { areas } = JSON.parse(text) as { areas: SpawnArea[] };
		expect(areas).toEqual([
			{
				coverUrl: `/api/art/cover/area/open-meadow/640.webp?v=${version(FILES.meadow640)}`,
				kind: "area",
				markerIds: ["z0"],
				markers: 1,
				name: "Open Meadow",
				slug: "open-meadow",
				unplaced: 1,
			},
		]);
	});

	test("wrong kinds and hidden records are not found", async () => {
		const paths = [
			"/markers/monster/meadow-grub",
			`/markers/area/${HIDDEN_WORD}-vault`,
			"/spawns/area/open-meadow",
			`/spawns/boss/${HIDDEN_WORD}-warden`,
			"/spawns/dragon/x",
		];
		for (const path of paths) {
			// biome-ignore lint/performance/noAwaitInLoops: sequential requests keep the failing path obvious
			expect({ path, status: (await get(path)).status }).toEqual({
				path,
				status: 404,
			});
		}
	});
});
