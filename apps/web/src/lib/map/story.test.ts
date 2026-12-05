import { describe, expect, test } from "bun:test";

import type { Stage, StageGroup } from "./model";
import { mergeStory } from "./story";

const group = (id: string, count: number): StageGroup => ({
	cat: "monster",
	count,
	id,
	name: id,
});

const area = (param: string, width: number, height: number): Stage => ({
	entry: { kind: "area", slug: param },
	facts: [[{ label: "Level", value: param }]],
	glyphs: {},
	ground: { maskUrl: `/mask/${param}.png` },
	groups: [group("monster:slime", 1), group(`monster:${param}`, 1)],
	height,
	legend: {
		boss: "Boss",
		campaignBoss: "Campaign boss",
		chaosFog: "Chaos fog",
		chest: "Chest",
		event: "Event",
		landmark: "Landmark",
		monster: "Monster",
		quest: "Quest",
		rift: "Rift",
		travel: "Travel",
	},
	markers: [
		{
			cat: "monster",
			f: 0,
			g: "monster:slime",
			id: "a",
			label: "Slime",
			x: 10,
			y: 20,
		},
		{
			bounds: [0, 0, 4, 4],
			cat: "monster",
			f: 0,
			g: `monster:${param}`,
			id: "b",
			label: param,
			x: 2,
			y: 2,
		},
	],
	name: param,
	param,
	unplaced: [],
	width,
});

describe("mergeStory", () => {
	const story = mergeStory(
		{ name: "Campaign 1", slug: "campaign-1" },
		[
			{
				code: 1,
				place: { height: 100, width: 50, x: -100, y: 40 },
				stage: area("one", 50, 100),
			},
			// Drawn shorter on the layout than its own grid: markers squash with it.
			{
				code: 2,
				place: { height: 50, width: 50, x: 20, y: -10 },
				stage: area("two", 50, 100),
			},
		],
		[[0, 1]]
	);

	test("moves each area's markers by its place, from one shared corner", () => {
		expect(story).not.toBeNull();
		const byId = new Map(story?.markers.map((m) => [m.id, m]));
		// Corner is (-100 - 18, -10 - 18).
		expect(byId.get("1-a")).toMatchObject({ p: 0, x: 28, y: 88 });
		expect(byId.get("2-a")).toMatchObject({ p: 1, x: 148, y: 28 });
		expect(byId.get("2-b")?.bounds).toEqual([138, 18, 142, 20]);
		expect(story?.width).toBe(20 + 50 + 18 - (-100 - 18));
		expect(story?.height).toBe(40 + 100 + 18 - (-10 - 18));
	});

	test("adds up groups across areas and keeps one fact sheet per text", () => {
		expect(story?.groups.find((g) => g.id === "monster:slime")?.count).toBe(2);
		expect(story?.groups).toHaveLength(3);
		expect(story?.facts).toHaveLength(2);
		const ids = story?.markers.map((m) => m.id) ?? [];
		expect(new Set(ids).size).toBe(ids.length);
	});

	test("lists the places and paths, and opens as a campaign", () => {
		expect(story?.param).toBe("campaign:campaign-1");
		expect(story?.entry).toEqual({ kind: "campaign", slug: "campaign-1" });
		expect(story?.places?.map((p) => [p.code, p.param, p.x, p.y])).toEqual([
			[1, "one", 18, 68],
			[2, "two", 138, 18],
		]);
		expect(story?.routes).toEqual([[0, 1]]);
	});

	test("an empty campaign has no map", () => {
		expect(mergeStory({ name: "x", slug: "x" }, [], [])).toBeNull();
	});
});
