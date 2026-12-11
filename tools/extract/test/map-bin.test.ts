import { describe, expect, test } from "bun:test";

import {
	FIXED_ONE,
	parseMapBin,
	tileBlocked,
	tilePassage,
	tileZone,
} from "../src/map-bin";
import { renderMapLayout, TILE_PIXELS } from "../src/map-render";
import { zonePlacements } from "../src/map-zones";
import { encodeString, encodeVint } from "./helpers";

const WIDTH = 4;
const HEIGHT = 3;
const BLOCKED = 1 << 6;
const PASSAGE = 1 << 5;

/** High 32 bits of a tile record with a zone index split over bits 44-47 and 32-33. */
const tileHi = (zone: number, flags = 0): number =>
	((zone & 0x0f) << 12) | ((zone >> 4) & 0x03) | flags;

/**
 * An old (format 0x0a) asset id table: `count` 16-byte ids with one extra
 * byte before entry 4, 12, 20 and so on.
 */
function assetIdTable(count: number): number[] {
	const bytes = [...encodeVint(count)];
	for (let i = 0; i < count; i += 1) {
		if (i % 8 === 4) {
			bytes.push(0);
		}
		bytes.push(0xfb, ...Array.from({ length: 15 }, (_, n) => (i + n) & 0xff));
	}
	return bytes;
}

function prefabSection(): number[] {
	const bytes = [
		...encodeVint(2),
		...encodeString("pf_viewpoint"),
		...encodeString("pf_quest_luna"),
	];
	const arrays = [
		[1.5 * FIXED_ONE, 3.5 * FIXED_ONE],
		[0.5 * FIXED_ONE, 2.5 * FIXED_ONE],
		[270 * FIXED_ONE, 0],
		[FIXED_ONE, FIXED_ONE],
		[1001, 1003],
	];
	for (const values of arrays) {
		bytes.push(...encodeVint(values.length), ...values.flatMap(encodeVint));
	}
	return bytes;
}

/** A map in the current format, or in the old one when `oldAssetIds` is set. */
function buildMap(
	zoneNames: string[],
	his: number[],
	oldAssetIds?: number
): Uint8Array {
	const old = oldAssetIds !== undefined;
	const bytes: number[] = [
		0x0f,
		old ? 0x0a : 0x23,
		...encodeVint(WIDTH),
		...encodeVint(HEIGHT),
		1,
	];
	bytes.push(...encodeVint(WIDTH * HEIGHT));
	for (const hi of his) {
		bytes.push(
			1,
			0,
			0,
			0,
			hi & 0xff,
			(hi >>> 8) & 0xff,
			(hi >>> 16) & 0xff,
			(hi >>> 24) & 0xff
		);
	}
	if (old) {
		bytes.push(...assetIdTable(oldAssetIds));
	}
	bytes.push(
		...encodeVint(zoneNames.length),
		...zoneNames.flatMap(encodeString)
	);
	bytes.push(...encodeVint(1), ...encodeString("layer-guid"));
	bytes.push(
		...encodeVint(1),
		...encodeVint(1),
		...encodeVint(2 * FIXED_ONE + 1)
	);
	if (!old) {
		bytes.push(...prefabSection());
	}
	bytes.push(0, 0, ...encodeString('[{"type":"quest","msg":"TID_X"}]'), 0);
	return new Uint8Array(bytes);
}

describe("map_bin", () => {
	const names = [
		"",
		"zone_a",
		...Array.from({ length: 16 }, (_, i) => `filler_${i}`),
		"zone_far",
	];
	const his = [
		tileHi(1),
		tileHi(1),
		0,
		BLOCKED,
		tileHi(1),
		0,
		tileHi(18),
		BLOCKED,
		PASSAGE,
		0,
		0,
		tileHi(1),
	];
	const map = parseMapBin(buildMap(names, his));

	test("reads the header, zone names, marker layers and prefabs", () => {
		expect(map.width).toBe(WIDTH);
		expect(map.height).toBe(HEIGHT);
		expect(map.zoneNames).toEqual(names);
		expect(map.markerLayers).toEqual([
			{ id: "layer-guid", points: [{ x: 2, y: 1 }] },
		]);
		expect(map.prefabs).toEqual([
			{
				code: 1001,
				name: "pf_viewpoint",
				rotation: 270,
				scale: 1,
				x: 1.5,
				y: 0.5,
			},
			{
				code: 1003,
				name: "pf_quest_luna",
				rotation: 0,
				scale: 1,
				x: 3.5,
				y: 2.5,
			},
		]);
		expect(map.scripts).toEqual([[{ msg: "TID_X", type: "quest" }]]);
	});

	test("decodes tile flags and zone indexes above 15", () => {
		expect(tileBlocked(map, 3)).toBe(true);
		expect(tileBlocked(map, 0)).toBe(false);
		expect(tilePassage(map, 8)).toBe(true);
		expect(tileZone(map, 0)).toBe(1);
		expect(tileZone(map, 6)).toBe(18);
	});

	test("groups connected tiles of one zone", () => {
		const placements = zonePlacements(map);
		const zoneA = placements.filter((p) => p.zone === "zone_a");
		expect(zoneA).toHaveLength(2);
		expect(zoneA[0]).toMatchObject({
			maxX: 1,
			maxY: 1,
			minX: 0,
			minY: 0,
			tiles: 3,
		});
		expect(zoneA[1]).toMatchObject({ tiles: 1, x: 3.5, y: 2.5 });
		expect(placements.find((p) => p.zone === "zone_far")?.tiles).toBe(1);
	});

	test("skips zone indexes past the zone names", () => {
		const short = parseMapBin(buildMap(["", "zone_a"], his));
		const zones = zonePlacements(short).map((p) => p.zone);
		expect(new Set(zones)).toEqual(new Set(["zone_a"]));
	});

	test("renders one image pixel block per tile", () => {
		const png = renderMapLayout(map);
		const view = new DataView(png.buffer);
		expect(view.getUint32(16)).toBe(WIDTH * TILE_PIXELS);
		expect(view.getUint32(20)).toBe(HEIGHT * TILE_PIXELS);
	});

	test("rejects a tile count that does not match the size", () => {
		const broken = buildMap(names, his);
		broken[5] = 0x05;
		expect(() => parseMapBin(broken)).toThrow("tile count");
	});

	test.each([0, 3, 4, 5, 12, 13, 203])(
		"reads an old map with %i asset ids and no prefabs",
		(count) => {
			const old = parseMapBin(buildMap(names, his, count));
			expect(old.zoneNames).toEqual(names);
			expect(old.markerLayers).toEqual(map.markerLayers);
			expect(old.prefabs).toEqual([]);
			expect(old.scripts).toEqual(map.scripts);
			expect(tileZone(old, 6)).toBe(18);
		}
	);

	test("reads a 9.x to 13.x map: format 0x0a in the current layout", () => {
		const bytes = buildMap(names, his);
		bytes[1] = 0x0a;
		const mid = parseMapBin(bytes);
		expect(mid.zoneNames).toEqual(names);
		expect(mid.markerLayers).toEqual(map.markerLayers);
		expect(mid.prefabs).toEqual(map.prefabs);
		expect(mid.scripts).toEqual(map.scripts);
	});

	test("reads an empty 13.x map whose zone count passes as an asset id count", () => {
		const bytes = buildMap([""], his);
		bytes[1] = 0x0a;
		const empty = parseMapBin(bytes);
		expect(empty.zoneNames).toEqual([""]);
		expect(empty.markerLayers).toEqual(map.markerLayers);
		expect(empty.prefabs).toEqual(map.prefabs);
	});

	test("reads a 2.x map with named asset tables and no marker layers", () => {
		const current = buildMap(names, his);
		const tilesEnd = 6 + WIDTH * HEIGHT * 8;
		const strings = (values: string[]): number[] => [
			...encodeVint(values.length),
			...values.flatMap(encodeString),
		];
		const bytes = new Uint8Array([
			...current.subarray(0, tilesEnd),
			...strings(["", "w01_dc Sand Cliff Dark"]),
			...strings(["", "dc Pillar2", "dc Tree06"]),
			...strings(names),
			...encodeVint(2),
			0,
			5,
			...encodeVint(1),
			...encodeString("47763c38-2751-4a27-a7a4-beda9813ff06"),
			...encodeString('[{"type":"quest","msg":"TID_X"}]'),
		]);
		bytes[1] = 0x07;
		const beta = parseMapBin(bytes);
		expect(beta.zoneNames).toEqual(names);
		expect(beta.markerLayers).toEqual([]);
		expect(beta.prefabs).toEqual([]);
		expect(beta.scripts).toEqual(map.scripts);
		expect(tileZone(beta, 6)).toBe(18);
	});
});
