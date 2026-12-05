import { describe, expect, test } from "bun:test";

import {
	campaignFrame,
	campaignPlace,
	type PlacedArea,
	toCampaignPoint,
} from "./campaign-map";

/*
 * Two made-up areas on a layout that counts y upwards: A is 10 by 10 tiles
 * with its bottom left corner at (0, 0), B is 4 by 6 at (10, 5). B's top
 * (y 11) is the top of the campaign, so B is drawn at the top of the map and
 * A one tile lower.
 */
const A: PlacedArea = {
	mapHeight: 10,
	mapWidth: 10,
	placement: { worldX: 0, worldY: 0 },
};
const B: PlacedArea = {
	mapHeight: 6,
	mapWidth: 4,
	placement: { worldX: 10, worldY: 5 },
};

describe("campaign map", () => {
	const frame = campaignFrame([A, B]);
	if (!frame) {
		throw new Error("no frame");
	}

	test("the frame spans every area's map", () => {
		expect(frame).toEqual({ height: 11, left: 0, top: 11, width: 14 });
	});

	test("an area's top left corner flips the layout's upward y", () => {
		expect(campaignPlace(A, frame)).toEqual({
			height: 10,
			width: 10,
			x: 0,
			y: 1,
		});
		expect(campaignPlace(B, frame)).toEqual({
			height: 6,
			width: 4,
			x: 10,
			y: 0,
		});
	});

	test("a marker moves with its area, its own y still down", () => {
		const place = campaignPlace(B, frame);
		expect(toCampaignPoint({ x: 2.5, y: 3.5 }, place)).toEqual({
			x: 12.5,
			y: 3.5,
		});
		expect(
			toCampaignPoint({ x: 0.5, y: 9.5 }, campaignPlace(A, frame))
		).toEqual({
			x: 0.5,
			y: 10.5,
		});
	});

	test("the map's height counts, not a stale placement height", () => {
		// The same place as B, but its map grew 4 tiles at the top.
		const taller: PlacedArea = { ...B, mapHeight: 10 };
		const grown = campaignFrame([A, taller]);
		expect(grown?.top).toBe(15);
		expect(grown && campaignPlace(taller, grown)).toEqual({
			height: 10,
			width: 4,
			x: 10,
			y: 0,
		});
		expect(grown && campaignPlace(A, grown).y).toBe(5);
	});

	test("negative layout positions work the same", () => {
		const left: PlacedArea = {
			mapHeight: 2,
			mapWidth: 3,
			placement: { worldX: -5, worldY: -4 },
		};
		const f = campaignFrame([left, A]);
		expect(f).toEqual({ height: 14, left: -5, top: 10, width: 15 });
		expect(f && campaignPlace(left, f)).toEqual({
			height: 2,
			width: 3,
			x: 0,
			y: 12,
		});
	});

	test("no areas, no frame", () => {
		expect(campaignFrame([])).toBeUndefined();
	});
});
