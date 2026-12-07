/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { ResolvedRef } from "@mocodb/game-data/entity";
import type { MapZone } from "@mocodb/game-data/zone";
import { ZONE_KINDS } from "@mocodb/game-data/zone";

import {
	isCategoryOff,
	isOn,
	NO_FILTERS,
	parseFilters,
	setCategory,
	setEverything,
	toggleThing,
} from "./filters";
import { estimateWidth, ZONE_NAME } from "./label-measure";
import { clusterRuleOf, typesOf } from "./marker-types";
import { CATEGORIES, isZoneCategory, ZONE_CATEGORY } from "./model";
import { zoneEntries, zoneNames } from "./stage-zones";
import { labelFits, ringsPath, zonePath, zoneTolerance } from "./zone-render";
import { levelTilePx, zoomLevel } from "./zoom-level";

/* Zones shaped like data.map.zones of the import (packages/game-data/src/zone.ts). */

const fog = (code: number, extra: Partial<MapZone> = {}): MapZone => ({
	center: { x: 3, y: 2 },
	id: `fog${code}`,
	kind: "chaosFog",
	label: `Chaos Fog ${code}`,
	marker: `e${code}`,
	nameKey: "TID_BATTLE_MAP_ENCOUNTERS",
	rings: [[0, 0, 6, 0, 6, 4, 0, 4]],
	room: 2,
	source: "map script.encounters.encArea, areaDiagonals",
	stats: [
		{
			label: "Energy cost",
			source: "map script.encounters.energyCost",
			value: 5,
		},
	],
	tiles: 24,
	...extra,
});

const safe = (n: number): MapZone => ({
	center: { x: 20, y: 20 },
	id: `safe${n}`,
	kind: "safeZone",
	label: "Safe Area",
	nameKey: "TID_STATION_ENTERING",
	rings: [[18, 18, 22, 18, 22, 22, 18, 22]],
	room: 2,
	source: "map script.safeZones",
	stats: [],
	tiles: 16,
});

const quest: MapZone = {
	center: { x: 40.5, y: 40.5 },
	circle: { radius: 10, x: 40.5, y: 40.5 },
	id: "quest0",
	kind: "questArea",
	label: "Vine Bother",
	ref: { key: "c01_m05_VineBother", kind: "questline" },
	rings: [],
	room: 10,
	source: "map script quests.objectives.area (centre x, y and width)",
	stats: [
		{
			label: "Quest step",
			source: "map script quests",
			value: "Clear the vines around the old well",
		},
	],
	tiles: 314.16,
};

const questline: ResolvedRef = {
	key: "c01_m05_VineBother",
	kind: "questline",
	name: "Vine Bother",
	slug: "vine-bother",
};

describe("zones in the type table", () => {
	test("every zone kind of the data has its own category, listed with the others", () => {
		for (const kind of ZONE_KINDS) {
			const cat = ZONE_CATEGORY[kind];
			expect(CATEGORIES).toContain(cat);
			expect(isZoneCategory(cat)).toBe(true);
		}
		expect(CATEGORIES.filter(isZoneCategory)).toEqual([
			"fogArea",
			"questArea",
			"safeArea",
		]);
		expect(isZoneCategory("chaosFog")).toBe(false);
	});

	test("zones never merge into count bubbles", () => {
		for (const cat of CATEGORIES.filter(isZoneCategory)) {
			for (const type of typesOf(cat)) {
				expect(clusterRuleOf(type).mode).toBe("shape");
			}
		}
		expect(clusterRuleOf("chaosFog").mode).toBe("point");
	});

	test("show all, hide all and one kind at a time, saved like the other types", () => {
		const off = setEverything(false);
		expect(isCategoryOff(off, "fogArea")).toBe(true);
		expect(isCategoryOff(off, "safeArea")).toBe(true);
		expect(isCategoryOff(off, "questArea")).toBe(true);
		const noSafe = setCategory(NO_FILTERS, "safeArea", false);
		expect(isOn(noSafe, "safeArea", "safeArea:Safe Area")).toBe(false);
		expect(isOn(noSafe, "fogArea", "fogArea:Chaos Fog 1")).toBe(true);
		const oneFog = toggleThing(noSafe, "fogArea", "fogArea:Chaos Fog 2");
		expect(parseFilters(JSON.stringify(oneFog))).toEqual(oneFog);
	});

	test("legend names: the game's Chaos Fog word, then plain names", () => {
		expect(zoneNames("Chaos Fog")).toEqual({
			fogArea: "Chaos Fog area",
			questArea: "Quest area",
			safeArea: "Safe area",
		});
	});
});

describe("zone entries for the stage", () => {
	const entries = zoneEntries(
		[
			fog(1),
			fog(2, {
				rule: {
					afterZone: "fog1",
					hidden: true,
					message: "Follow the main quest first",
					quest: { code: 1002, name: "Luna", step: 3 },
					unblockedBy: [4, 1002, 3],
				},
			}),
			safe(0),
			safe(1),
			quest,
		],
		{ "questline:c01_m05_VineBother": questline }
	);

	test("a marker on the label point carries the zone's id, group and category", () => {
		expect(entries.map((entry) => entry.marker)).toEqual([
			{
				cat: "fogArea",
				g: "fogArea:Chaos Fog 1",
				id: "fog1",
				label: "Chaos Fog 1",
				x: 3,
				y: 2,
			},
			{
				cat: "fogArea",
				g: "fogArea:Chaos Fog 2",
				id: "fog2",
				label: "Chaos Fog 2",
				x: 3,
				y: 2,
			},
			{
				cat: "safeArea",
				g: "safeArea:Safe Area",
				id: "safe0",
				label: "Safe Area",
				x: 20,
				y: 20,
			},
			{
				cat: "safeArea",
				g: "safeArea:Safe Area",
				id: "safe1",
				label: "Safe Area",
				x: 20,
				y: 20,
			},
			{
				cat: "questArea",
				g: "questArea:questline:c01_m05_VineBother",
				id: "quest0",
				label: "Vine Bother",
				x: 40.5,
				y: 40.5,
			},
		]);
		expect(entries[4]?.sorted.ref).toEqual(questline);
	});

	test("the shape keeps rings, or the circle of a region given as one", () => {
		expect(entries[0]?.shape).toEqual({
			circle: undefined,
			kind: "chaosFog",
			rings: [[0, 0, 6, 0, 6, 4, 0, 4]],
			room: 2,
		});
		expect(entries[4]?.shape.circle).toEqual({ r: 10, x: 40.5, y: 40.5 });
	});

	test("card lines: size, when it opens, its stats, and the game's words", () => {
		expect(entries[1]?.facts).toEqual([
			{ label: "Area", value: "24 tiles" },
			{ label: "Opens after", value: "Chaos Fog 1" },
			{ label: "Opens with quest", value: "Luna, step 3" },
			{ label: "Before it opens", value: "Hidden" },
			{ label: "Energy cost", value: "5" },
			{ label: "While shut", value: "Follow the main quest first", wide: true },
		]);
		expect(entries[4]?.facts).toEqual([
			{ label: "Radius", value: "10 tiles" },
			{
				label: "Quest step",
				value: "Clear the vines around the old well",
				wide: true,
			},
		]);
	});
});

describe("zone drawing helpers", () => {
	test("four zoom levels per doubling, clamped at the ends", () => {
		expect(zoomLevel(1)).toBe(0);
		expect(zoomLevel(1.5)).toBe(2);
		expect(zoomLevel(2)).toBe(4);
		expect(zoomLevel(8)).toBe(12);
		expect(zoomLevel(0.25)).toBe(-8);
		expect(zoomLevel(0)).toBe(-16);
		expect(zoomLevel(1e9)).toBe(28);
		expect(levelTilePx(12)).toBe(8);
		// Never more than 0.6 px off on screen at the smallest zoom of the level.
		expect(zoneTolerance(12) * levelTilePx(12)).toBeCloseTo(0.6);
	});

	test("rings become closed sub-paths with short numbers", () => {
		expect(
			ringsPath([
				[0, 0, 4, 0, 4, 4],
				[1.234_567, 1, 2, 1, 2, 2],
				[5, 5],
			])
		).toBe("M0 0L4 0L4 4ZM1.23 1L2 1L2 2Z");
	});

	test("outlines lose detail the zoom cannot show, and small pieces vanish far out", () => {
		const wobbly = [0, 0, 5, 0.05, 10, 0, 10, 10, 5, 9.95, 0, 10];
		const zone = { kind: "chaosFog" as const, rings: [wobbly], room: 5 };
		expect(zonePath(zone, zoomLevel(64))).toBe(
			"M0 0L5 0.05L10 0L10 10L5 9.95L0 10Z"
		);
		expect(zonePath(zone, zoomLevel(2))).toBe("M0 0L10 0L10 10L0 10Z");
		expect(zonePath(zone, zoomLevel(0.05))).toBe("");
	});

	test("a name shows only when it fits inside its zone", () => {
		const label = "Chaos Fog 12";
		const width = estimateWidth(label, ZONE_NAME);
		const room = 5;
		expect(labelFits({ room }, width, width / (room * 2))).toBe(true);
		expect(labelFits({ room }, width, (width / (room * 2)) * 0.9)).toBe(false);
		expect(labelFits({ room: 0.2 }, estimateWidth("A", ZONE_NAME), 4)).toBe(
			false
		);
	});
});
