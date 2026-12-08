import { describe, expect, test } from "bun:test";

import type { CampaignData } from "@mocodb/game-data/entity";

import { buildImport } from "../src/import/build";
import {
	type CampaignOpenArea,
	campaignPlacement,
} from "../src/import/campaign-layout";
import { area, writeExtract } from "./import-fixtures";

/*
 * Made-up campaign layouts. The worlds json counts y upwards from the bottom
 * left corner of each area; the import turns that into the top left corner with
 * y counting down, sized by the area's own map.
 */

const raw = (
	scene: string,
	worldX: number,
	worldY: number,
	width: number,
	height: number
): CampaignOpenArea => ({
	code: 1,
	height,
	map: scene.toLowerCase(),
	scene,
	width,
	worldX,
	worldY,
});

/** Where a point of an area map lands on the campaign map (the web's transform). */
const onCampaign = (
	placement: ReturnType<typeof campaignPlacement>,
	x: number,
	y: number
) => ({ x: placement.worldX + x, y: placement.worldY + y });

describe("campaign layout", () => {
	test("y is flipped: the raw bottom left corner becomes the top left", () => {
		const placed = campaignPlacement(raw("c01_m01_A", 5, 10, 20, 30), {
			height: 30,
			width: 20,
		});
		expect(placed).toEqual({
			area: { key: "c01_m01_A", kind: "area" },
			code: 1,
			height: 30,
			width: 20,
			worldX: 5,
			worldY: -40,
		});
	});

	test("an area higher up on the layout comes out above, touching the one below", () => {
		const upper = campaignPlacement(raw("c01_m01_Up", 0, 10, 10, 10), {
			height: 10,
			width: 10,
		});
		const lower = campaignPlacement(raw("c01_m02_Down", 0, 0, 10, 10), {
			height: 10,
			width: 10,
		});
		expect(upper.worldY).toBeLessThan(lower.worldY);
		expect(upper.worldY + upper.height).toBe(lower.worldY);
		// The bottom row of the upper map meets the top row of the lower map.
		expect(onCampaign(upper, 4.5, 9.5)).toEqual({ x: 4.5, y: -10.5 });
		expect(onCampaign(lower, 4.5, 0.5)).toEqual({ x: 4.5, y: -9.5 });
	});

	test("the area's map size wins over a stale placement size", () => {
		// 14.4.0 c01_m03b: placement 52x82 at (212, 86), map 52x100.
		const placed = campaignPlacement(raw("c01_m03b_B", 212, 86, 52, 82), {
			height: 100,
			width: 52,
		});
		expect(placed.width).toBe(52);
		expect(placed.height).toBe(100);
		expect(placed.worldY).toBe(-186);
		// Its gate at (20.5, 81.5) of the map lands 18.5 tiles above the box bottom.
		expect(onCampaign(placed, 20.5, 81.5)).toEqual({ x: 232.5, y: -104.5 });
	});

	test("the map's width counts too", () => {
		const placed = campaignPlacement(raw("c01_m01_W", 0, 0, 40, 10), {
			height: 10,
			width: 44,
		});
		expect(placed.width).toBe(44);
	});

	test("negative positions keep their sign rules", () => {
		// 14.4.0 c01_m07: (90, -193), 140x160; c01_m01: (-186, 217), 184x128.
		const low = campaignPlacement(raw("c01_m07_C", 90, -193, 140, 160), {
			height: 160,
			width: 140,
		});
		const high = campaignPlacement(raw("c01_m01_S", -186, 217, 184, 128), {
			height: 128,
			width: 184,
		});
		expect(low.worldX).toBe(90);
		expect(low.worldY).toBe(33);
		expect(high.worldX).toBe(-186);
		expect(high.worldY).toBe(-345);
		expect(high.worldY).toBeLessThan(low.worldY);
	});

	test("a corner on the axis is 0, not -0", () => {
		const placed = campaignPlacement(raw("c01_m01_Z", 0, -8, 8, 8), {
			height: 8,
			width: 8,
		});
		expect(Object.is(placed.worldY, 0)).toBe(true);
	});

	test("without a map the raw size is used", () => {
		const placed = campaignPlacement(raw("c01_m01_N", 3, 4, 6, 7), undefined);
		expect(placed).toMatchObject({
			height: 7,
			width: 6,
			worldX: 3,
			worldY: -11,
		});
	});

	test("the import writes the placement from the area's own map", () => {
		const built = buildImport(
			writeExtract({
				english: { TID_FIELD: "FIELD" },
				maps: {
					// 3 wide, 5 high; the worlds json says 3x2.
					c01_m01_field: { ground: ["###", "###", "###", "###", "###"] },
				},
				tables: {
					battle_scenes: [area("c01_m01_Field", { TID: "TID_FIELD" })],
				},
				worlds: {
					"6": {
						campaignId: 1,
						code: 6,
						name: "Campaign 1",
						openAreas: [raw("c01_m01_Field", -4, 6, 3, 2)],
					},
				},
			})
		).entities;
		const campaign = built.find((e) => e.kind === "campaign");
		if (!campaign) {
			throw new Error("no campaign built");
		}
		expect((campaign.data as CampaignData).areas).toEqual([
			{
				area: { key: "c01_m01_Field", kind: "area" },
				code: 1,
				// Its ground, traced from the layout image: the whole 3x5 field.
				ground: {
					label: { x: 1.5, y: 2.5 },
					rings: [[0, 0, 3, 0, 3, 5, 0, 5]],
					room: 1.5,
					tiles: 15,
				},
				height: 5,
				width: 3,
				worldX: -4,
				worldY: -11,
			},
		]);
	});
});
