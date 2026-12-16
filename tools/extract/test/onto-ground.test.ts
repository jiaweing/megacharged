import { describe, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { AreaData, MapMarker } from "@mocodb/game-data/entity";

import { buildImport } from "../src/import/build";
import { groundFromLayout } from "../src/import/key-swatches";
import { ExtractedData } from "../src/import/load";
import { drawnGround, nearestGround } from "../src/import/onto-ground";
import { fixture, tempDir } from "./helpers";
import {
	area,
	entry,
	layoutPng,
	placement,
	writeExtract,
} from "./import-fixtures";

/*
 * A made-up 40 by 24 map: ground in the box x 24 to 39, y 4 to 19, and one
 * loose tile of ground at x 18, y 16 that nothing stands on (so the site does
 * not draw it). One drog zone on the ground, ambushes painted into the walls
 * (one 4 tiles left of the ground, one patch of 3 tiles above it, one next to
 * the loose tile), a key swatch far off in the top left corner, a landmark in
 * the wall and a Chaos Fog encounter whose entry and boss spawner are below
 * the ground.
 */
const WIDTH = 40;
const HEIGHT = 24;
const drawn = (x: number, y: number): boolean =>
	x >= 24 && x < WIDTH && y >= 4 && y <= 19;
const GROUND = Array.from({ length: HEIGHT }, (_row, y) =>
	Array.from({ length: WIDTH }, (_cell, x) =>
		drawn(x, y) || (x === 18 && y === 16) ? "#" : "."
	).join("")
);

const markers = (): MapMarker[] => {
	const woods = buildImport(
		writeExtract({
			english: {
				TID_DROG: "Drog",
				TID_KING: "Drog King",
				TID_WOODS: "Woods",
			},
			maps: {
				woods: {
					ground: GROUND,
					placements: [
						placement("z_drog", 30, 10),
						placement("z_ambush", 20, 10),
						placement("z_ambush", 30, 0, 32, 0),
						placement("z_king", 0, 0),
						placement("z_ambush", 17, 16),
					],
					prefabs: ["generic_interactionpoint_sacredsite"],
					scripts: [
						{
							encounters: [
								{
									code: 7,
									nexus: [26, 21],
									spawners: [{ x: 36, y: 22, zone: "z_king" }],
								},
							],
						},
					],
				},
			},
			tables: {
				battle_scenes: [area("WOODS", { TID: "TID_WOODS" })],
				characters: [
					entry("Drog", { CharacterType: "Normal", TID: "TID_DROG" }),
					entry("King", { CharacterType: "Boss", TID: "TID_KING" }),
				],
				zones: [
					entry("z_drog", { NPC: "Drog" }),
					entry("z_ambush", { IsAmbush: true, NPC: "Drog" }),
					entry("z_king", { NPC: "King" }),
				],
			},
		})
	).entities.find((e) => e.kind === "area" && e.key === "WOODS");
	return (woods?.data as AreaData | undefined)?.map?.markers ?? [];
};

const spot = (marker: MapMarker | undefined) =>
	marker && { x: marker.x, y: marker.y };

describe("pins on the ground", () => {
	const all = markers();
	const byId = (id: string) => all.find((marker) => marker.id === id);

	test("a spawn on the ground keeps its spot", () => {
		expect(spot(byId("z0"))).toEqual({ x: 30.5, y: 10.5 });
	});

	test("an ambush painted into the wall shows on the nearest ground tile", () => {
		expect(spot(byId("z1"))).toEqual({ x: 24.5, y: 10.5 });
		expect(byId("z1")?.zone).toBe("z_ambush");
	});

	test("a patch in the wall moves its pin but keeps its painted tiles", () => {
		expect(spot(byId("z2"))).toEqual({ x: 31.5, y: 4.5 });
		expect(byId("z2")?.bounds).toEqual({
			maxX: 33,
			maxY: 1,
			minX: 30,
			minY: 0,
			tiles: 3,
		});
	});

	test("loose ground the site does not draw is not a place for a pin", () => {
		// The loose tile at x 18 is 1 tile away, the drawn ground 7.
		expect(spot(byId("z4"))).toEqual({ x: 24.5, y: 16.5 });
	});

	test("a landmark in the wall shows on the ground too", () => {
		expect(spot(byId("p0"))).toEqual({ x: 24.5, y: 4.5 });
	});

	test("a Chaos Fog entry and its boss spawner below the ground move onto it", () => {
		expect(spot(byId("e7"))).toEqual({ x: 26.5, y: 19.5 });
		expect(spot(byId("e7b0"))).toEqual({ x: 36.5, y: 19.5 });
		expect(byId("e7b0")?.zone).toBe("z_king");
	});

	test("an unplaced key swatch keeps the swatch spot", () => {
		expect(byId("z3")?.unplaced).toBe(true);
		expect(spot(byId("z3"))).toEqual({ x: 0.5, y: 0.5 });
	});

	test("every placed pin of the map is on drawn ground", () => {
		const placed = all.filter((m) => !m.unplaced);
		expect(placed.map((m) => m.id).sort()).toEqual([
			"e7",
			"e7b0",
			"p0",
			"z0",
			"z1",
			"z2",
			"z4",
		]);
		for (const marker of placed) {
			expect(drawn(Math.floor(marker.x), Math.floor(marker.y))).toBe(true);
		}
	});
});

describe("nearest ground tile", () => {
	const grid = groundFromLayout(
		layoutPng(["#....", ".....", "....#"]),
		5,
		3,
		4
	);
	if (!grid) {
		throw new Error("no grid");
	}

	test("a spot on ground stays", () => {
		expect(nearestGround(grid, { x: 0.5, y: 0.5 })).toBeUndefined();
	});

	test("goes by straight-line distance, not by steps", () => {
		// Tiles (0, 0) and (4, 2) are both 2 steps from tile (2, 1); (4, 2) is nearer.
		expect(nearestGround(grid, { x: 2.9, y: 1.9 })).toEqual({ x: 4.5, y: 2.5 });
		expect(nearestGround(grid, { x: 1.1, y: 1.1 })).toEqual({ x: 0.5, y: 0.5 });
	});

	test("on a tie the topmost tile wins", () => {
		expect(nearestGround(grid, { x: 2.5, y: 1.5 })).toEqual({ x: 0.5, y: 0.5 });
	});

	test("a spot off the map comes onto it", () => {
		expect(nearestGround(grid, { x: -3.2, y: 0.5 })).toEqual({
			x: 0.5,
			y: 0.5,
		});
		expect(nearestGround(grid, { x: 9, y: 2.5 })).toEqual({ x: 4.5, y: 2.5 });
		expect(nearestGround(grid, { x: 4.5, y: 40 })).toEqual({ x: 4.5, y: 2.5 });
	});

	test("a map with no ground gives nothing", () => {
		const empty = groundFromLayout(layoutPng(["..", ".."]), 2, 2, 4);
		if (!empty) {
			throw new Error("no grid");
		}
		expect(nearestGround(empty, { x: 0.5, y: 0.5 })).toBeUndefined();
	});
});

/*
 * The 11 campaign maps of the real 14.4.0 extract (fixtures/campaign-14.4.0:
 * layout images, teleport gates and map scripts), run through the real import.
 */
describe("campaign maps of 14.4.0", () => {
	const dir = tempDir();
	cpSync(fixture("campaign-14.4.0"), dir, { recursive: true });
	mkdirSync(join(dir, "tables", "csv_logic"), { recursive: true });
	for (const name of ["characters", "gear", "questlines", "skills", "zones"]) {
		const path = join(dir, "tables", "csv_logic", `${name}.json`);
		if (!existsSync(path)) {
			writeFileSync(path, "[]");
		}
	}
	const data = new ExtractedData(dir);
	const areas = buildImport(data).entities.filter((e) => e.kind === "area");

	test("every placed pin of every area is on the ground the site draws", () => {
		let pins = 0;
		for (const record of areas) {
			const { map: drawnMap, scene } = record.data as AreaData;
			const map = data.map(scene);
			const grid = map ? drawnGround(data, map) : undefined;
			expect(grid).toBeDefined();
			if (!(grid && drawnMap)) {
				continue;
			}
			for (const marker of drawnMap.markers.filter((m) => !m.unplaced)) {
				const at = Math.floor(marker.y) * grid.width + Math.floor(marker.x);
				expect([marker.id, grid.ground[at]]).toEqual([marker.id, 1]);
				pins += 1;
			}
		}
		expect(pins).toBeGreaterThan(0);
	});
});
