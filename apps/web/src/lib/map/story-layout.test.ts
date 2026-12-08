/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import type {
	CampaignAreaPlacement,
	CampaignData,
} from "@mocodb/game-data/entity";

import { areaField, groundRoom } from "./area-field";
import fixture from "./fixtures/campaign-14.4.0.json";
import { fillStoryLayout, storyLayout } from "./story-layout";

/*
 * The kept layout of the Dragonling World campaign, 14.4.0, against the
 * campaign record of the real import (fixtures/campaign-14.4.0.json), and
 * against a record as the API sent it before the import carried the layout:
 * boxes only.
 */

const full = fixture.campaign as unknown as CampaignData;
const layout = storyLayout("14.4.0", "campaign-1");

/** The record as imported before the layout fields: each area's box, each link's two ends. */
const bare = (): CampaignData => ({
	...full,
	areas: full.areas.map(
		({ area, code, height, width, worldX, worldY }): CampaignAreaPlacement => ({
			area,
			code,
			height,
			width,
			worldX,
			worldY,
		})
	),
	links: full.links.map(({ from, to }) => ({ from, to })),
});

describe("kept story layout, 14.4.0", () => {
	test("there is one for Dragonling World at 14.4.0, and none for another version or campaign", () => {
		expect(layout).toBeDefined();
		expect(Object.keys(layout?.areas ?? {})).toHaveLength(11);
		expect(storyLayout("14.5.0", "campaign-1")).toBeUndefined();
		expect(storyLayout("14.4.0", "campaign-2")).toBeUndefined();
	});

	test("a record with boxes only gets exactly what the import derives: ground, name spot, story step and gates", () => {
		const filled = fillStoryLayout(bare(), layout);
		expect(filled).toEqual(full);
	});

	test("every area is filled: an outline with ground under its label point, a name spot, a step from 1 to 11", () => {
		const filled = fillStoryLayout(bare(), layout);
		const steps: number[] = [];
		for (const placement of filled.areas) {
			const { ground, nameSpot, story } = placement;
			expect(ground?.rings.length).toBeGreaterThan(0);
			expect(nameSpot).toBeDefined();
			const field = areaField(ground?.rings ?? []);
			expect(field).toBeDefined();
			if (field && ground) {
				expect(
					groundRoom(field, ground.label.x, ground.label.y)
				).toBeGreaterThan(0);
			}
			steps.push(story?.order ?? 0);
		}
		expect(steps.sort((a, b) => a - b)).toEqual([
			1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
		]);
		expect(filled.links.every((link) => link.gates?.length === 2)).toBe(true);
	});

	test("what the API sends wins: a record that has its layout comes back as it is", () => {
		const own = structuredClone(full);
		const [first] = own.areas;
		if (!first) {
			throw new Error("the fixture has no area");
		}
		first.nameSpot = { x: 1, y: 2 };
		first.story = { order: 5, role: "main" };
		const filled = fillStoryLayout(own, layout);
		expect(filled).toEqual(own);
	});

	test("an area whose box differs from the kept one is left as it is, and no route is numbered from two sources", () => {
		const moved = bare();
		const [first, second] = moved.areas;
		if (!(first && second)) {
			throw new Error("the fixture has no areas");
		}
		first.width += 1;
		const filled = fillStoryLayout(moved, layout);
		expect(filled.areas[0]).toEqual(first);
		// The others still get their ground and name spot, but no area a story step.
		expect(filled.areas[1]?.ground).toBeDefined();
		expect(filled.areas[1]?.nameSpot).toBeDefined();
		expect(filled.areas.every((area) => area.story === undefined)).toBe(true);
		// A link to the changed area keeps no gate from the old map.
		for (const link of filled.links) {
			const touches =
				link.from.key === first.area.key || link.to.key === first.area.key;
			expect(link.gates === undefined).toBe(touches);
		}
	});

	test("without a kept layout the record comes back untouched", () => {
		const data = bare();
		expect(fillStoryLayout(data, undefined)).toBe(data);
		expect(
			fillStoryLayout(
				{
					...data,
					areas: data.areas.map((a) => ({ ...a, code: a.code + 100 })),
				},
				layout
			).areas.every((area) => area.ground === undefined)
		).toBe(true);
	});
});
