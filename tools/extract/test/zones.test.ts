import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { AreaData } from "@mocodb/game-data/entity";
import { distanceToShape } from "@mocodb/game-data/geometry/ring";
import type { MapZone } from "@mocodb/game-data/zone";

import { buildImport } from "../src/import/build";
import type { ExtractedData } from "../src/import/load";
import { buildMapZones } from "../src/import/zones";
import type { MapPrefab } from "../src/map-bin";
import { area, writeExtract } from "./import-fixtures";

/*
 * Zones from a real slice of mo.co 14.4.0 (fixtures/zones-14.4.0.json, its
 * `source` says which maps and fields): four Chaos Fog encounters and eight
 * safe area boxes of Tangled Tunnels, and two quest steps with a region.
 */

interface ZoneFixture {
	english: Record<string, string>;
	overgrownruinsStep: unknown;
	questlines: { name: string; rows: Record<string, unknown>[] }[];
	resources: { name: string; rows: Record<string, unknown>[] }[];
	shrinevillageStep: unknown;
	summoninggrounds: {
		height: number;
		prefabs: MapPrefab[];
		script: {
			encounters: { areaDiagonals?: number[][]; encArea: number[][] }[];
			safeZones: number[][];
		};
		width: number;
	};
}

const fixture = JSON.parse(
	readFileSync(join(import.meta.dir, "fixtures", "zones-14.4.0.json"), "utf8")
) as ZoneFixture;
const tunnels = fixture.summoninggrounds;
const rows = (height: number, width: number): string[] =>
	Array.from({ length: height }, () => "#".repeat(width));

const data: ExtractedData = writeExtract({
	english: { ...fixture.english, TID_TUNNELS: "Tangled Tunnels" },
	maps: {
		ruins: { scripts: [[fixture.overgrownruinsStep]] },
		tunnels: {
			ground: rows(tunnels.height, tunnels.width),
			scripts: [tunnels.script],
		},
		village: { scripts: [[fixture.shrinevillageStep]] },
	},
	tables: {
		battle_scenes: [area("TUNNELS", { TID: "TID_TUNNELS" })],
		questlines: fixture.questlines,
		resources: fixture.resources,
	},
});

/** The fixture writer numbers prefabs itself; put the real ones back. */
const mapOf = (name: string) => {
	const map = data.map(name);
	if (!map) {
		throw new Error(`fixture map ${name} is missing`);
	}
	return name === "tunnels" ? { ...map, prefabs: tunnels.prefabs } : map;
};

const zonesOf = (name: string): MapZone[] => buildMapZones(data, mapOf(name));
const byId = (zones: MapZone[], id: string): MapZone => {
	const zone = zones.find((item) => item.id === id);
	if (!zone) {
		throw new Error(`no zone ${id}`);
	}
	return zone;
};

/** Square tiles of boxes counted one by one, without the outline code. */
const boxTiles = (boxes: number[][]): number => {
	const tiles = new Set<string>();
	for (const [x = 0, y = 0, w = 0, h = 0] of boxes) {
		for (let dx = 0; dx < w; dx += 1) {
			for (let dy = 0; dy < h; dy += 1) {
				tiles.add(`${x + dx},${y + dy}`);
			}
		}
	}
	return tiles.size;
};

describe("Chaos Fog zones from the map script", () => {
	const zones = zonesOf("tunnels");
	const fog = zones.filter((zone) => zone.kind === "chaosFog");

	test("one zone per encounter, with the pin id and the game's name", () => {
		expect(fog.map((zone) => [zone.id, zone.label, zone.marker])).toEqual([
			["fog1", "Chaos Fog 1", "e1"],
			["fog2", "Chaos Fog 2", "e2"],
			["fog3", "Chaos Fog 3", "e3"],
			["fog23", "Chaos Fog 23", "e23"],
		]);
	});

	test("the area is the boxes plus half of each diagonal tile", () => {
		tunnels.script.encounters.forEach((encounter, index) => {
			const expected =
				boxTiles(encounter.encArea) +
				(encounter.areaDiagonals?.length ?? 0) / 2;
			expect(fog[index]?.tiles).toBe(expected);
		});
	});

	test("the label point lies inside the shape, with its room to the edge", () => {
		for (const zone of zones) {
			const inside = distanceToShape(zone.center, zone.rings);
			expect(inside).toBeGreaterThan(0);
			expect(Math.abs(inside - zone.room)).toBeLessThan(0.02);
		}
	});

	test("unlock rules: quest step, earlier encounter, hidden until open", () => {
		expect(byId(zones, "fog1").rule).toBeUndefined();
		expect(byId(zones, "fog1").stats).toEqual([
			{
				label: "Energy cost",
				source: "map script.encounters.energyCost",
				value: 5,
			},
			{ label: "Spawners", source: "map script.encounters.spawners", value: 2 },
		]);
		expect(byId(zones, "fog2").rule).toEqual({
			message: "Talk to Luna to proceed",
			quest: { code: 1002, name: "Luna", step: 3 },
			unblockedBy: [4, 1002, 3],
		});
		expect(byId(zones, "fog3").rule).toEqual({
			afterZone: "fog2",
			message: "Follow the main quest first",
			unblockedBy: [2, 2, 0],
		});
		expect(byId(zones, "fog23").rule).toMatchObject({
			hidden: true,
			quest: { code: 1014, name: "Spirit", step: 5 },
		});
	});
});

describe("safe areas", () => {
	const safe = zonesOf("tunnels").filter((zone) => zone.kind === "safeZone");

	test("boxes that touch make one area each, named as the game names it", () => {
		// In this slice box [32, 136, 1, 1] touches none of the others (row 135
		// is in a box the slice leaves out), so it stands alone.
		expect(safe.map((zone) => [zone.id, zone.label, zone.tiles])).toEqual([
			["safe0", "Safe Area", 70],
			["safe1", "Safe Area", 99],
			["safe2", "Safe Area", 1],
		]);
		expect(safe.reduce((sum, zone) => sum + zone.tiles, 0)).toBe(
			boxTiles(tunnels.script.safeZones)
		);
	});
});

describe("quest regions", () => {
	test("an areaPolygon is the shape as drawn, named by its questline", () => {
		const [zone] = zonesOf("ruins");
		expect(zone).toMatchObject({
			id: "quest0",
			kind: "questArea",
			label: "Maskless And Afraid",
			ref: { key: "c01_m03_MasklessAndAfraid", kind: "questline" },
			source: "map script quests.objectives.areaPolygon",
		});
		expect(zone?.circle).toBeUndefined();
		expect(zone?.rings).toHaveLength(1);
		expect(zone?.rings[0]).toHaveLength(48 * 2);
		expect(zone?.stats.map((stat) => stat.label)).toEqual([
			"Quest step",
			"Objective",
		]);
	});

	test("without a polygon the region is the circle of its centre tile and half its width", () => {
		const [zone] = zonesOf("village");
		expect(zone?.circle).toEqual({ radius: 10, x: 28.5, y: 52.5 });
		expect(zone?.center).toEqual({ x: 28.5, y: 52.5 });
		expect(zone?.rings).toEqual([]);
		expect(zone?.room).toBe(10);
	});
});

describe("zones in the import", () => {
	const built = buildImport(data);
	const tunnelsArea = built.entities.find(
		(entity) => entity.kind === "area" && entity.key === "TUNNELS"
	);
	const map = (tunnelsArea?.data as AreaData | undefined)?.map;

	test("the area record holds its zones next to its markers", () => {
		expect(map?.zones?.map((zone) => zone.id)).toEqual([
			"fog1",
			"fog2",
			"fog3",
			"fog23",
			"safe0",
			"safe1",
			"safe2",
		]);
	});

	test("every Chaos Fog zone names a pin that the map has", () => {
		const pins = new Set(map?.markers.map((marker) => marker.id));
		for (const zone of map?.zones ?? []) {
			if (zone.kind === "chaosFog") {
				expect(pins.has(zone.marker ?? "")).toBe(true);
			}
		}
	});
});
