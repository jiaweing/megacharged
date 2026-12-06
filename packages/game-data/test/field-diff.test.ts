import { expect, test } from "bun:test";

import { diffFields, diffPublicViews, pathSegments } from "../src/field-diff";
import type { PublicView } from "../src/public-view";

/* Made-up records; nothing here comes from the game. */

const stat = (label: string, value: number | string | boolean) => ({
	label,
	source: `table.${label}`,
	value,
});

const view = (extra: Partial<PublicView> = {}): PublicView => ({
	data: {},
	name: "Old Sword",
	refs: [],
	stats: [],
	...extra,
});

test("an identical view has no changes", () => {
	const record = view({
		data: { levels: [[stat("Damage", 10)]], skill: "Slash" },
		stats: [stat("Damage", 10)],
	});
	expect(diffPublicViews(record, structuredClone(record))).toEqual([]);
});

test("stats are matched by label and keep their numbers", () => {
	const before = view({ stats: [stat("Damage", 10), stat("Range", 300)] });
	const after = view({ stats: [stat("Range", 300), stat("Damage", 12)] });
	expect(diffPublicViews(before, after)).toEqual([
		{ after: 12, before: 10, path: "stats.Damage" },
	]);
});

test("a stat that appears or goes is one change with its value", () => {
	const before = view({
		stats: [stat("Damage", 10), stat("Cooldown ms", 900)],
	});
	const after = view({ stats: [stat("Damage", 10), stat("Heal per hit", 4)] });
	expect(diffPublicViews(before, after)).toEqual([
		{ after: 4, path: "stats.Heal per hit" },
		{ before: 900, path: "stats.Cooldown ms" },
	]);
});

test("name, variant and description come first, in page order", () => {
	const before = view({ description: "Sharp.", stats: [stat("Damage", 1)] });
	const after = view({
		description: "Very sharp.",
		name: "New Sword",
		stats: [stat("Damage", 2)],
		variant: "Tier 2",
	});
	expect(diffPublicViews(before, after).map((field) => field.path)).toEqual([
		"name",
		"variant",
		"description",
		"stats.Damage",
	]);
});

test("references are matched by identity, so a reorder is not a change", () => {
	const grub = { key: "grub", kind: "monster" as const };
	const meadow = { key: "meadow", kind: "area" as const };
	const before = view({ refs: [grub, meadow] });
	expect(diffPublicViews(before, view({ refs: [meadow, grub] }))).toEqual([]);
	expect(diffPublicViews(before, view({ refs: [meadow] }))).toEqual([
		{ before: grub, path: "refs[monster:grub]" },
	]);
});

test("list items with a ref are matched by it and diffed inside", () => {
	const drop = (key: string, chance: number) => ({
		chance,
		ref: { key, kind: "weapon" },
	});
	const before = { drops: [drop("old_sword", 5), drop("bow", 1)] };
	const after = { drops: [drop("bow", 1), drop("old_sword", 7)] };
	expect(diffFields(before, after, "data")).toEqual([
		{ after: 7, before: 5, path: "data.drops[weapon:old_sword].chance" },
	]);
});

test("markers by id, spawns by area and zone, variants by character", () => {
	const spawn = (zone: string, placements: number) => ({
		area: { key: "meadow", kind: "area" },
		encounter: false,
		placements,
		zone,
	});
	const before = {
		markers: [{ id: "z0", x: 1 }],
		spawns: [spawn("east", 2), spawn("west", 3)],
		variants: [{ character: "Grub", stats: [stat("Health", 100)] }],
	};
	const after = {
		markers: [
			{ id: "z1", x: 4 },
			{ id: "z0", x: 2 },
		],
		spawns: [spawn("west", 3), spawn("east", 5)],
		variants: [{ character: "Grub", stats: [stat("Health", 120)] }],
	};
	expect(diffFields(before, after, "data")).toEqual([
		{ after: { id: "z1", x: 4 }, path: "data.markers[z1]" },
		{ after: 2, before: 1, path: "data.markers[z0].x" },
		{ after: 5, before: 2, path: "data.spawns[area:meadow/east].placements" },
		{ after: 120, before: 100, path: "data.variants[Grub].stats.Health" },
	]);
});

test("items with the same identity are told apart by their order", () => {
	const before = {
		list: [
			{ key: "a", n: 1 },
			{ key: "a", n: 2 },
		],
	};
	const after = {
		list: [
			{ key: "a", n: 1 },
			{ key: "a", n: 3 },
		],
	};
	expect(diffFields(before, after)).toEqual([
		{ after: 3, before: 2, path: "list[a#2].n" },
	]);
});

test("other lists are matched by index", () => {
	const before = { steps: [{ text: "Find" }, { text: "Bring" }] };
	const after = {
		steps: [{ text: "Find" }, { text: "Carry" }, { text: "Go" }],
	};
	expect(diffFields(before, after, "data")).toEqual([
		{ after: "Carry", before: "Bring", path: "data.steps[1].text" },
		{ after: { text: "Go" }, path: "data.steps[2]" },
	]);
});

test("level tables are matched by index, then their stats by label", () => {
	const before = { levels: [[stat("Damage", 5)], [stat("Damage", 6)]] };
	const after = { levels: [[stat("Damage", 5)], [stat("Damage", 8)]] };
	expect(diffFields(before, after, "data")).toEqual([
		{ after: 8, before: 6, path: "data.levels[1].Damage" },
	]);
});

test("a type change or a missing value is one change with the whole value", () => {
	expect(diffFields({ a: [1] }, { a: { b: 1 } })).toEqual([
		{ after: { b: 1 }, before: [1], path: "a" },
	]);
	expect(diffFields({ a: 1 }, {})).toEqual([{ before: 1, path: "a" }]);
	expect(diffFields({ a: 1, b: undefined }, { a: 1 })).toEqual([]);
});

test("paths split back into their steps", () => {
	expect(pathSegments("data.levels[1].Heal per hit")).toEqual([
		{ kind: "field", name: "data" },
		{ kind: "field", name: "levels" },
		{ id: "1", kind: "item" },
		{ kind: "field", name: "Heal per hit" },
	]);
	expect(pathSegments("data.spawns[area:meadow/east].placements")).toEqual([
		{ kind: "field", name: "data" },
		{ kind: "field", name: "spawns" },
		{ id: "area:meadow/east", kind: "item" },
		{ kind: "field", name: "placements" },
	]);
});
