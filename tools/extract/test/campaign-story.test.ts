import { describe, expect, test } from "bun:test";

import type { CampaignOpenArea } from "../src/import/campaign-layout";
import {
	campaignStory,
	nameSpot,
	travelTargets,
} from "../src/import/campaign-story";
import type { ExtractedMap } from "../src/import/load";

/* Made-up campaigns for the edge cases of the story walk; the real one is in campaign-14.4.0.test.ts. */

const open = (scene: string): CampaignOpenArea => ({
	code: 1,
	height: 10,
	map: scene.toLowerCase(),
	scene,
	width: 10,
	worldX: 0,
	worldY: 0,
});

const mapTo = (...targets: string[]): ExtractedMap => ({
	height: 10,
	markerLayers: [],
	name: "m",
	prefabs: [],
	scripts: [
		[{ type: "msg" }],
		{
			mainQuestSteps: [
				[[4, 1000, 3]],
				targets.map((t) => ({ travelToArea: t })),
			],
		},
	],
	width: 10,
	zoneNames: [],
	zones: [],
});

const storyOf = (travel: Record<string, string[]>) => {
	const areas = Object.keys(travel).map(open);
	return campaignStory(areas, (area) => mapTo(...(travel[area.scene] ?? [])));
};

describe("campaign story", () => {
	test("travel targets come from the object scripts' main quest steps only", () => {
		expect(travelTargets(mapTo("c01_m02_X"))).toEqual(["c01_m02_X"]);
	});

	test("a line: the first is main, part maps inside are between, the last is final", () => {
		const story = storyOf({
			c01_m01_A: ["c01_m01b_B"],
			c01_m01b_B: ["c01_m02_C"],
			c01_m02_C: ["c01_m02b_D"],
			c01_m02b_D: [],
		});
		expect([...story.entries()]).toEqual([
			["c01_m01_A", { order: 1, role: "main" }],
			["c01_m01b_B", { order: 2, role: "between" }],
			["c01_m02_C", { order: 3, role: "main" }],
			["c01_m02b_D", { order: 4, role: "final" }],
		]);
	});

	test("a branch stops the walk: nothing past it gets an order, and nothing is final", () => {
		const story = storyOf({
			c01_m01_A: ["c01_m02_B", "c01_m03_C"],
			c01_m02_B: [],
			c01_m03_C: [],
		});
		expect([...story.entries()]).toEqual([
			["c01_m01_A", { order: 1, role: "main" }],
		]);
	});

	test("no travel steps, or two starts: no story", () => {
		expect(storyOf({ c01_m01_A: [], c01_m02_B: [] }).size).toBe(0);
		expect(
			storyOf({
				c01_m01_A: ["c01_m03_C"],
				c01_m02_B: ["c01_m03_C"],
				c01_m03_C: [],
			}).size
		).toBe(0);
	});

	test("a loop ends the walk where it comes back", () => {
		const story = storyOf({
			c01_m01_A: ["c01_m02_B"],
			c01_m02_B: ["c01_m01_A"],
		});
		expect(story.size).toBe(0);
	});

	test("the name spot is the middle plus the offsets, y read upwards; none without both", () => {
		const area = { ...open("c01_m01_A"), nameOffsetX: 3, nameOffsetY: 2 };
		expect(nameSpot(area, { height: 10, width: 20 })).toEqual({ x: 13, y: 3 });
		expect(
			nameSpot(open("c01_m01_A"), { height: 10, width: 20 })
		).toBeUndefined();
	});
});
