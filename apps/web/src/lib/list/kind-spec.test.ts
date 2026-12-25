/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { EntitySummary } from "@mocodb/game-data/api";
import { ENTITY_KINDS } from "@mocodb/game-data/kinds";

import { kindSpec, STAT_SORT } from "./kind-spec";
import { EMPTY_LIST, viewList } from "./list-view";

/* Made-up records only, no game data. */

const record = (name: string, facts: Partial<EntitySummary>): EntitySummary =>
	({
		key: name,
		kind: "weaponSkin",
		name,
		slug: name,
		stats: [],
		...facts,
	}) as EntitySummary;

const SKINS = [
	record("Ash Bow", { rarity: "Basic", weapon: "Bow" }),
	record("Birch Bow", {
		collection: "Woods",
		golden: true,
		rarity: "Epic",
		weapon: "Bow",
	}),
	record("Cold Axe", {
		collection: "Woods",
		rarity: "Epic",
		sources: ["sprintFree"],
		weapon: "Axe",
	}),
];

const sorted = (sort: string, spec = kindSpec("weaponSkin")) =>
	viewList(SKINS, spec, { ...EMPTY_LIST, sort }).items.map(({ name }) => name);

describe("what a Browse list is searched, filtered and sorted by", () => {
	test("every kind sorts by name first", () => {
		for (const kind of ENTITY_KINDS) {
			expect(kindSpec(kind).sorts[0]?.id).toBe("name");
		}
	});

	test("a weapon skin is found by its name, its set and its weapon", () => {
		const found = (search: string) =>
			viewList(SKINS, kindSpec("weaponSkin"), { ...EMPTY_LIST, search }).items
				.length;
		expect(found("birch")).toBe(1);
		expect(found("woods")).toBe(2);
		expect(found("axe")).toBe(1);
	});

	test("weapon, rarity, golden and the ways to get it are filters", () => {
		const { facets } = viewList(SKINS, kindSpec("weaponSkin"), EMPTY_LIST);
		expect(
			facets.map(({ id, options }) => [id, ...options.map(({ name }) => name)])
		).toEqual([
			["weapon", "Axe", "Bow"],
			["rarity", "Epic", "Basic"],
			["golden", "Golden only"],
		]);
	});

	test("the rarest come first, records without a set last", () => {
		expect(sorted("rarity")).toEqual(["Birch Bow", "Cold Axe", "Ash Bow"]);
		expect(sorted("weapon")).toEqual(["Cold Axe", "Ash Bow", "Birch Bow"]);
		const outfits = kindSpec("outfit");
		expect(sorted("collection", outfits).at(-1)).toBe("Ash Bow");
	});

	test("a stat sort is offered when the kind has one, the highest first", () => {
		const spec = kindSpec("monster", { label: "Most health", source: "hp" });
		const items = [
			record("Low", { stats: [stat(5)] }),
			record("None", {}),
			record("High", { stats: [stat(50)] }),
		];
		const view = viewList(items, spec, { ...EMPTY_LIST, sort: STAT_SORT });
		expect(view.items.map(({ name }) => name)).toEqual(["High", "Low", "None"]);
		expect(kindSpec("monster").sorts).toHaveLength(1);
	});
});

const stat = (value: number) =>
	({ label: "Health", source: "hp", value }) as EntitySummary["stats"][number];
