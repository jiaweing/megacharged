import { describe, expect, test } from "bun:test";
import { deflateSync } from "node:zlib";

import type {
	AreaData,
	CreatureData,
	MapMarker,
} from "@mocodb/game-data/entity";

import { buildImport } from "../src/import/build";
import type { DraftEntity } from "../src/import/entity-factory";
import {
	groundDistances,
	groundFromLayout,
	SWATCH_MIN_GROUND_DISTANCE,
} from "../src/import/key-swatches";
import { decodePng, encodePng } from "../src/png";
import {
	area,
	entry,
	layoutPng,
	placement,
	writeExtract,
} from "./import-fixtures";

/*
 * A made-up 40 by 24 map: ground in the box x 24 to 39, y 4 to 19, nothing
 * else. Its zones layer has a key in the top left corner (x 0 to 2), far from
 * the ground, as the level designers paint it; and one ambush zone painted
 * into the wall 4 tiles from the ground.
 */
const WIDTH = 40;
const HEIGHT = 24;
const GROUND = Array.from({ length: HEIGHT }, (_row, y) =>
	Array.from({ length: WIDTH }, (_cell, x) =>
		x >= 24 && y >= 4 && y <= 19 ? "#" : "."
	).join("")
);

const built = buildImport(
	writeExtract({
		english: {
			TID_BAT: "Bat",
			TID_GOLEM: "Golem",
			TID_GRUB: "Grub",
			TID_KING: "Grub King",
			TID_WOODS: "Woods",
			TID_WORM: "Worm",
		},
		maps: {
			woods: {
				ground: GROUND,
				placements: [
					placement("z_grub", 30, 10, 32, 11),
					placement("z_grub", 0, 0),
					placement("z_king", 0, 1),
					placement("z_king", 2, 1),
					placement("z_bat", 20, 10),
					placement("z_worm", 0, 3, 1, 3),
					placement("z_golem", 0, 6, 2, 6),
				],
			},
		},
		tables: {
			battle_scenes: [area("WOODS", { TID: "TID_WOODS" })],
			characters: [
				entry("Grub", { CharacterType: "Normal", TID: "TID_GRUB" }),
				entry("King", { CharacterType: "Boss", TID: "TID_KING" }),
				entry("Bat", { CharacterType: "Normal", TID: "TID_BAT" }),
				entry("Worm", { CharacterType: "Normal", TID: "TID_WORM" }),
				entry("Golem", { CharacterType: "Strong", TID: "TID_GOLEM" }),
			],
			zones: [
				entry("z_grub", { NPC: "Grub" }),
				entry("z_king", { NPC: "King" }),
				entry("z_bat", { NPC: "Bat" }),
				entry("z_worm", { NPC: "Worm" }),
				entry("z_golem", { NPC: "Golem" }),
			],
		},
	})
).entities;

const find = (kind: string, key: string): DraftEntity => {
	const entity = built.find((e) => e.kind === kind && e.key === key);
	if (!entity) {
		throw new Error(`no ${kind} ${key}`);
	}
	return entity;
};

const markers = (): MapMarker[] =>
	(find("area", "WOODS").data as AreaData).map?.markers ?? [];
const byId = (id: string): MapMarker | undefined =>
	markers().find((marker) => marker.id === id);
const placementsOf = (key: string, kind = "monster"): number[] =>
	(find(kind, key).data as CreatureData).spawns.map((site) => site.placements);

describe("key swatches", () => {
	test("a swatch of a zone with real paint is dropped", () => {
		expect(byId("z0")?.unplaced).toBeUndefined();
		expect(byId("z0")?.bounds).toBeDefined();
		expect(byId("z1")).toBeUndefined();
		expect(placementsOf("TID_GRUB")).toEqual([1]);
	});

	test("a zone painted only as a swatch stays listed, unplaced, once", () => {
		const king = markers().filter((marker) => marker.zone === "z_king");
		expect(king.map((marker) => [marker.id, marker.unplaced])).toEqual([
			["z2", true],
		]);
		expect(king[0]?.layer).toBe("boss");
		expect(placementsOf("TID_KING", "boss")).toEqual([0]);
		expect(find("boss", "TID_KING").released).toBe(true);
	});

	test("a two-tile swatch is unplaced and has no painted bounds", () => {
		const worm = byId("z5");
		expect(worm?.unplaced).toBe(true);
		expect(worm?.bounds).toBeUndefined();
	});

	test("an ambush painted into a wall near the ground stays a placed marker", () => {
		expect(byId("z4")?.unplaced).toBeUndefined();
		expect(placementsOf("TID_BAT")).toEqual([1]);
	});

	test("paint of three tiles is never a swatch, however far from the ground", () => {
		expect(byId("z6")?.unplaced).toBeUndefined();
		expect(byId("z6")?.bounds?.tiles).toBe(3);
	});

	test("marker ids keep their place in the zones list", () => {
		expect(markers().map((marker) => marker.id)).toEqual([
			"z0",
			"z2",
			"z4",
			"z5",
			"z6",
		]);
	});

	test("without a layout image nothing is a swatch", () => {
		const plain = buildImport(
			writeExtract({
				english: { TID_GRUB: "Grub", TID_WOODS: "Woods" },
				maps: { woods: { placements: [placement("z_grub", 0, 0)] } },
				tables: {
					battle_scenes: [area("WOODS", { TID: "TID_WOODS" })],
					characters: [
						entry("Grub", { CharacterType: "Normal", TID: "TID_GRUB" }),
					],
					zones: [entry("z_grub", { NPC: "Grub" })],
				},
			})
		).entities.find((e) => e.key === "WOODS");
		const data = plain?.data as AreaData | undefined;
		const [only] = data?.map?.markers ?? [];
		expect(only?.zone).toBe("z_grub");
		expect(only?.unplaced).toBeUndefined();
	});
});

describe("ground of a layout image", () => {
	test("ground tiles are the opaque ones", () => {
		const grid = groundFromLayout(layoutPng(["#..", ".#."]), 3, 2, 4);
		expect([...(grid?.ground ?? [])]).toEqual([1, 0, 0, 0, 1, 0]);
	});

	test("an image of another size gives no grid", () => {
		expect(groundFromLayout(layoutPng(["#."]), 3, 1, 4)).toBeUndefined();
	});

	test("distances count steps to any of the 8 neighbours", () => {
		const grid = groundFromLayout(layoutPng(["#...", "....", "...."]), 4, 3, 4);
		if (!grid) {
			throw new Error("no grid");
		}
		expect([...groundDistances(grid)]).toEqual([
			0, 1, 2, 3, 1, 1, 2, 3, 2, 2, 2, 3,
		]);
	});

	test("a map without ground has no distances", () => {
		const grid = groundFromLayout(layoutPng(["..", ".."]), 2, 2, 4);
		if (!grid) {
			throw new Error("no grid");
		}
		expect([...groundDistances(grid)]).toEqual([-1, -1, -1, -1]);
	});

	test("the fixture keeps swatch and ambush on their sides of the threshold", () => {
		const grid = groundFromLayout(layoutPng(GROUND), WIDTH, HEIGHT, 4);
		if (!grid) {
			throw new Error("no grid");
		}
		const distance = groundDistances(grid);
		expect(distance[1 * WIDTH + 2]).toBeGreaterThanOrEqual(
			SWATCH_MIN_GROUND_DISTANCE
		);
		expect(distance[10 * WIDTH + 20]).toBeLessThan(SWATCH_MIN_GROUND_DISTANCE);
	});
});

describe("decodePng", () => {
	test("reads back what encodePng wrote", () => {
		const rgba = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
		const png = decodePng(encodePng(3, 1, rgba));
		expect([png.width, png.height]).toEqual([3, 1]);
		expect([...png.rgba]).toEqual([...rgba]);
	});

	test("undoes the sub, up, average and paeth row filters", () => {
		// Two pixels per row; each row is filtered against the row above it.
		const pixels = [
			[10, 20, 30, 255, 40, 50, 60, 255],
			[11, 22, 33, 255, 44, 55, 66, 255],
			[12, 24, 36, 255, 48, 60, 72, 255],
			[13, 26, 39, 255, 52, 65, 78, 255],
			[14, 28, 42, 255, 56, 70, 84, 255],
		];
		const filtered = pixels.flatMap((row, y) => {
			const up = pixels[y - 1] ?? row.map(() => 0);
			const out = row.map((value, i) => {
				const left = i >= 4 ? (row[i - 4] as number) : 0;
				const above = up[i] as number;
				const upLeft = i >= 4 ? (up[i - 4] as number) : 0;
				const paeth = (() => {
					const p = left + above - upLeft;
					const [pa, pb, pc] = [p - left, p - above, p - upLeft].map(Math.abs);
					if (
						(pa as number) <= (pb as number) &&
						(pa as number) <= (pc as number)
					) {
						return left;
					}
					return (pb as number) <= (pc as number) ? above : upLeft;
				})();
				const predictor = [0, left, above, (left + above) >> 1, paeth][
					y
				] as number;
				return (value - predictor + 256) & 0xff;
			});
			return [y, ...out];
		});
		const header = new Uint8Array(13);
		const view = new DataView(header.buffer);
		view.setUint32(0, 2);
		view.setUint32(4, pixels.length);
		header.set([8, 6, 0, 0, 0], 8);
		// The decoder does not check CRCs, so these chunks carry zero ones.
		const chunk = (type: string, body: Uint8Array): number[] => {
			const size = new Uint8Array(4);
			new DataView(size.buffer).setUint32(0, body.length);
			return [...size, ...new TextEncoder().encode(type), ...body, 0, 0, 0, 0];
		};
		const png = new Uint8Array([
			0x89,
			0x50,
			0x4e,
			0x47,
			0x0d,
			0x0a,
			0x1a,
			0x0a,
			...chunk("IHDR", header),
			...chunk("IDAT", new Uint8Array(deflateSync(new Uint8Array(filtered)))),
			...chunk("IEND", new Uint8Array()),
		]);
		expect([...decodePng(png).rgba]).toEqual(pixels.flat());
	});

	test("refuses a file that is not a PNG", () => {
		expect(() => decodePng(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).toThrow(
			"not a PNG file"
		);
	});
});
