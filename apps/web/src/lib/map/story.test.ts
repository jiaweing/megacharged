import { describe, expect, test } from "bun:test";

import type { Stage, StageGroup, StagePlace } from "./model";
import { mergeStory, routePlaces } from "./story";

const group = (id: string, count: number): StageGroup => ({
	cat: "monster",
	count,
	id,
	name: id,
	type: "monster",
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
		fogArea: "Chaos fog area",
		landmark: "Landmark",
		monster: "Monster",
		quest: "Quest",
		questArea: "Quest area",
		rift: "Rift",
		safeArea: "Safe area",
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
		{
			cat: "fogArea",
			f: 0,
			g: "fogArea:Chaos Fog 1",
			id: "fog1",
			label: "Chaos Fog 1",
			x: 2,
			y: 2,
			z: 0,
		},
		{
			cat: "questArea",
			f: 0,
			g: "questArea:Vine Bother",
			id: "quest0",
			label: "Vine Bother",
			x: 10,
			y: 10,
			z: 1,
		},
	],
	name: param,
	param,
	unplaced: [],
	width,
	zones: [
		{ kind: "chaosFog", rings: [[0, 0, 4, 0, 4, 4, 0, 4]], room: 2 },
		{ circle: { r: 5, x: 10, y: 10 }, kind: "questArea", rings: [], room: 5 },
	],
});

/** Size of the merged story map below, and a point of it turned half round with the map. */
const W = 20 + 50 + 18 - (-100 - 18);
const H = 40 + 100 + 18 - (-10 - 18);
const turned = (x: number, y: number) => ({ x: W - x, y: H - y });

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
		[
			{
				from: 0,
				gates: [
					{ x: 49, y: 50 },
					{ x: 1, y: 10 },
				],
				to: 1,
			},
		]
	);

	test("moves each area's markers by its place, from one shared corner, and turns the map half round", () => {
		expect(story).not.toBeNull();
		expect(story?.width).toBe(W);
		expect(story?.height).toBe(H);
		const byId = new Map(story?.markers.map((m) => [m.id, m]));
		// Corner is (-100 - 18, -10 - 18): before the turn 1-a is at (28, 88), 2-a at (148, 28).
		expect(byId.get("1-a")).toMatchObject({ p: 0, ...turned(28, 88) });
		expect(byId.get("2-a")).toMatchObject({ p: 1, ...turned(148, 28) });
		// A painted patch stays min first: (138, 18) to (142, 20) before the turn.
		expect(byId.get("2-b")?.bounds).toEqual([W - 142, H - 20, W - 138, H - 18]);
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
		// Top left corners of the turned boxes: (18, 68) 50 by 100 and (138, 18) 50 by 50 before.
		expect(
			story?.places?.map((p) => [p.code, p.param, p.x, p.y, p.w, p.h, p.turned])
		).toEqual([
			[1, "one", W - 68, H - 168, 50, 100, true],
			[2, "two", W - 188, H - 68, 50, 50, true],
		]);
		// Gate to gate, each gate moved (and scaled) with its own area: (67, 118) and (139, 23) before.
		expect(story?.routes).toEqual([
			{ from: 0, points: [turned(67, 118), turned(139, 23)], to: 1 },
		]);
	});

	test("moves and scales each zone with its area, pointing at the merged list", () => {
		const fog = story?.markers.find((m) => m.id === "2-fog1");
		const quest = story?.markers.find((m) => m.id === "2-quest0");
		expect(story?.zones).toHaveLength(4);
		// Area two sits at (138, 18) before the turn and is drawn at half its height.
		const ring = [138, 18, 142, 18, 142, 20, 138, 20].map((v, i) =>
			i % 2 === 0 ? W - v : H - v
		);
		expect(story?.zones[fog?.z ?? -1]).toEqual({
			circle: undefined,
			kind: "chaosFog",
			rings: [ring],
			room: 1,
		});
		// Size and room stay positive on the turned map.
		expect(story?.zones[quest?.z ?? -1]?.circle).toEqual({
			r: 3.75,
			...turned(148, 23),
		});
		expect(fog).toMatchObject(turned(140, 19));
	});

	test("a record of two types in two areas becomes two groups, one per legend row", () => {
		const boss = (cat: "boss" | "campaignBoss"): Stage => {
			const base = area(cat, 50, 50);
			return {
				...base,
				groups: [{ cat, count: 1, id: "boss:ONE", name: "One", type: cat }],
				markers: [
					{ cat, f: 0, g: "boss:ONE", id: "x", label: "One", x: 1, y: 1 },
				],
				zones: [],
			};
		};
		const merged = mergeStory(
			{ name: "c", slug: "c" },
			[
				{
					code: 1,
					place: { height: 50, width: 50, x: 0, y: 0 },
					stage: boss("boss"),
				},
				{
					code: 2,
					place: { height: 50, width: 50, x: 60, y: 0 },
					stage: boss("campaignBoss"),
				},
			],
			[]
		);
		expect(merged?.groups.map((g) => [g.id, g.cat, g.count])).toEqual([
			["boss:ONE", "boss", 1],
			["boss:ONE#campaignBoss", "campaignBoss", 1],
		]);
		const groupOf = new Map(merged?.groups.map((g) => [g.id, g]));
		for (const marker of merged?.markers ?? []) {
			expect(groupOf.get(marker.g)?.cat).toBe(marker.cat);
		}
	});

	test("an empty campaign has no map", () => {
		expect(mergeStory({ name: "x", slug: "x" }, [], [])).toBeNull();
	});
});

describe("routePlaces", () => {
	const place = (code: number, order?: number): StagePlace => ({
		code,
		ground: {},
		h: 10,
		name: `Area ${code}`,
		order,
		param: `a${code}`,
		w: 10,
		x: 0,
		y: 0,
	});

	test("areas with story steps come in the order of the steps", () => {
		const route = routePlaces([place(7, 3), place(1, 1), place(2, 2)]);
		expect(route.map((p) => p.code)).toEqual([1, 2, 7]);
	});

	test("data without the story steps has no route", () => {
		expect(routePlaces([place(1), place(2), place(7)])).toEqual([]);
		expect(routePlaces([place(1, 1), place(2)])).toEqual([]);
		expect(routePlaces([])).toEqual([]);
	});
});
