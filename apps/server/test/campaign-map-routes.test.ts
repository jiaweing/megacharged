import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import {
	GameEntityModel,
	GameVersionModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { AreaMarkers, CampaignMarkers } from "@mocodb/game-data/api";
import type { StoredArt } from "@mocodb/game-data/art";
import type {
	AreaData,
	CampaignData,
	EntityRef,
	MapMarker,
	MarkerLayer,
} from "@mocodb/game-data/entity";
import type { GameEntityRecord } from "@mocodb/game-data/records";
import { Hono } from "hono";

import { createGameRoutes } from "../src/routes/game";
import { HIDDEN_WORD, shown, versionRow } from "./game-fixtures";

/*
 * GET /api/markers/campaign/:slug on a made-up campaign: two released areas
 * and one hidden area on a layout that counts y upwards. Field (10 by 10
 * tiles) has its bottom left corner at (0, 0), Hill (4 wide, its map 6 high
 * although the placement says 5) at (10, 5). Nothing from the game.
 */

const VERSION = "3.0.0";
const FIELD: EntityRef = { key: "c09_field", kind: "area" };
const HILL: EntityRef = { key: "c09_hill", kind: "area" };
const CAVE: EntityRef = { key: `${HIDDEN_WORD}_cave`, kind: "area" };
const GRUB: EntityRef = { key: "field_grub", kind: "monster" };
const WARDEN: EntityRef = { key: `${HIDDEN_WORD}_warden`, kind: "boss" };
const CAMPAIGN: EntityRef = { key: "campaign_9", kind: "campaign" };

const LEGEND = Object.fromEntries(
	["boss", "campaignBoss", "chaosFog", "event", "monster", "poi"].map((l) => [
		l,
		l,
	])
) as Record<MarkerLayer, string>;

const marker = (
	id: string,
	x: number,
	y: number,
	extra: Partial<MapMarker> = {}
): MapMarker => ({
	id,
	label: "Field Grub",
	layer: "monster",
	ref: GRUB,
	stats: [{ label: "Level", source: "zones.Level", value: 3 }],
	x,
	y,
	...extra,
});

const area = (
	ref: EntityRef,
	name: string,
	width: number,
	height: number,
	markers: MapMarker[]
): GameEntityRecord =>
	shown(VERSION, "area", ref.key, name, {
		data: {
			campaign: CAMPAIGN,
			map: { height, legend: LEGEND, markers, tilePixels: 4, width },
			scene: ref.key,
			sceneType: "OpenWorld",
		} satisfies AreaData,
		refs: [GRUB, CAMPAIGN],
	});

const MAP_FILE = `${"b".repeat(20)}.webp`;
const fieldArt: StoredArt = {
	map: {
		files: { full: MAP_FILE },
		height: 160,
		palette: {
			edge: "#202020",
			ground: "#808080",
			passage: "#4060a0",
			shade: "#101010",
		},
		pixelsPerTile: 16,
		width: 160,
	},
};

const campaignData: CampaignData = {
	areas: [
		{ area: FIELD, code: 1, height: 10, width: 10, worldX: 0, worldY: 0 },
		{ area: HILL, code: 2, height: 5, width: 4, worldX: 10, worldY: 5 },
		{ area: CAVE, code: 3, height: 50, width: 50, worldX: -90, worldY: 40 },
	],
	code: 9,
	kindLabel: "Campaign",
	links: [{ from: FIELD, to: HILL }],
	number: 9,
};

const RECORDS: GameEntityRecord[] = [
	{
		...area(FIELD, "Field", 10, 10, [
			marker("z0", 2.5, 3.5, {
				bounds: { maxX: 4, maxY: 5, minX: 1, minY: 2, tiles: 6 },
			}),
			marker("z1", 5, 5, { label: "warden", layer: "boss", ref: WARDEN }),
			marker("z2", 0.5, 0.5, { unplaced: true }),
		]),
		art: fieldArt,
	},
	area(HILL, "Hill", 4, 6, [
		marker("z0", 2.5, 3.5),
		marker("p0", 1, 1, { label: "Gate", layer: "poi", ref: undefined }),
	]),
	{
		...shown(VERSION, "area", CAVE.key, `${HIDDEN_WORD} cave`, {
			data: {
				campaign: CAMPAIGN,
				map: {
					height: 50,
					legend: LEGEND,
					markers: [marker("z0", 1, 1)],
					tilePixels: 4,
					width: 50,
				},
				scene: CAVE.key,
				sceneType: "OpenWorld",
			} satisfies AreaData,
		}),
		released: false,
	},
	shown(VERSION, "monster", GRUB.key, "Field Grub"),
	{
		...shown(VERSION, "boss", WARDEN.key, `${HIDDEN_WORD} warden`),
		released: false,
	},
	{
		...shown(VERSION, "campaign", CAMPAIGN.key, "Grub Land", {
			data: campaignData,
			refs: [FIELD, HILL, CAVE],
		}),
		slug: "campaign-9",
	},
	{
		...shown(
			VERSION,
			"campaign",
			`${HIDDEN_WORD}_campaign`,
			`${HIDDEN_WORD} campaign`,
			{
				data: {
					...campaignData,
					areas: [campaignData.areas[0] as CampaignData["areas"][number]],
				},
			}
		),
		released: false,
	},
];

const app = new Hono().route("/api", createGameRoutes());
let database: TestDatabase | undefined;
let answer: CampaignMarkers;
let text = "";

beforeAll(async () => {
	database = await connectTestDatabase("campaign_map");
	await Promise.all([GameEntityModel.init(), GameVersionModel.init()]);
	await GameEntityModel.insertMany(RECORDS);
	await GameVersionModel.insertMany([versionRow(VERSION, RECORDS)]);
	const response = await app.request("/api/markers/campaign/campaign-9");
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toBe("public, max-age=300");
	text = await response.text();
	answer = JSON.parse(text) as CampaignMarkers;
});

afterAll(async () => {
	await database?.close();
});

describe("GET /api/markers/campaign/:slug", () => {
	test("the map spans the released areas only, at their places", () => {
		expect([answer.width, answer.height]).toEqual([14, 11]);
		expect(
			answer.areas.map((a) => [a.ref.slug, a.x, a.y, a.width, a.height])
		).toEqual([
			["field", 0, 1, 10, 10],
			["hill", 10, 0, 4, 6],
		]);
	});

	test("each area carries its name, layout image and map art", () => {
		const [field, hill] = answer.areas;
		expect(field?.ref).toMatchObject({
			key: FIELD.key,
			kind: "area",
			name: "Field",
		});
		expect(field?.mapImageUrl).toBe("/api/maps/area/field.png");
		expect(field?.mapArtUrl).toBe(
			`/api/art/map/area/field.webp?v=${"b".repeat(20)}`
		);
		expect(hill?.mapArtUrl).toBeUndefined();
	});

	test("markers move into campaign tiles and name their area", () => {
		expect(
			answer.markers.map((m) => [m.area, m.id, m.x, m.y, m.unplaced])
		).toEqual([
			["field", "z0", 2.5, 4.5, undefined],
			["field", "z2", 0.5, 1.5, true],
			["hill", "z0", 12.5, 3.5, undefined],
			["hill", "p0", 11, 1, undefined],
		]);
	});

	test("markers keep the light shape of an area map, refs resolved", async () => {
		const [first] = answer.markers;
		expect(first).toEqual({
			area: "field",
			id: "z0",
			label: "Field Grub",
			layer: "monster",
			ref: expect.objectContaining({
				key: GRUB.key,
				name: "Field Grub",
				slug: "field-grub",
			}),
			x: 2.5,
			y: 4.5,
		});
		const own = (await (
			await app.request("/api/markers/area/field")
		).json()) as AreaMarkers;
		expect(own.markers.map((m) => [m.id, m.x, m.y])).toEqual([
			["z0", 2.5, 3.5],
			["z2", 0.5, 0.5],
		]);
	});

	test("nothing unreleased leaves: no hidden area, marker or ref", () => {
		expect(text).not.toMatch(new RegExp(HIDDEN_WORD, "i"));
		expect(answer.markers.some((m) => m.id === "z1")).toBe(false);
	});

	test("a hidden or unknown campaign is not found", async () => {
		const responses = await Promise.all(
			[`${HIDDEN_WORD}-campaign`, "no-such-campaign"].map((slug) =>
				app.request(`/api/markers/campaign/${slug}`)
			)
		);
		expect(responses.map((response) => response.status)).toEqual([404, 404]);
	});
});
