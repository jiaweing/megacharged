import { describe, expect, test } from "bun:test";
import type { SearchResult } from "@mocodb/game-data/api";
import type { EntityKind } from "@mocodb/game-data/kinds";

import { searchSections } from "./search-sections";

const hit = (
	kind: EntityKind,
	kindLabel: string,
	name: string,
	match?: number
): SearchResult =>
	({
		key: name,
		kind,
		kindLabel,
		match,
		name,
		slug: name.toLowerCase().replaceAll(" ", "-"),
		stats: [],
	}) as SearchResult;

const groupsOf = (results: SearchResult[]): string[] =>
	searchSections(results, 6).map((section) => section.group.id);

/**
 * GET /api/search?q=hornbow on the live data (11 Dec 2026), top results in
 * the API's order with their scores: the weapon by its own name (0), then
 * dojos and a boss found only by words in their other text (5003).
 */
const HORNBOW = [
	hit("weapon", "Weapon", "Hornbow", 0),
	hit("dojo", "Dojo", "Aggression Rewarded", 5003),
	hit("dojo", "Dojo", "Broken Arrow", 5003),
	hit("boss", "Boss", "Kyudo", 5003),
];

describe("search groups", () => {
	test('"hornbow" shows the gear group with Hornbow above the dojos found by other words', () => {
		// The fixed order put Places first, above the exact weapon.
		expect(groupsOf(HORNBOW)).toEqual(["gear", "places", "creatures"]);
		expect(searchSections(HORNBOW, 6)[0]?.results[0]?.name).toBe("Hornbow");
	});

	test("groups that match equally well keep the fixed order", () => {
		// "grand": both names start with the query (1000).
		const grand = [
			hit("boss", "Boss", "Grand Librarian", 1000),
			hit("rift", "Rift", "Grand Library", 1000),
			hit("boss", "Boss", "Grand Totem", 1000),
		];
		expect(groupsOf(grand)).toEqual(["places", "creatures"]);
	});

	test("results without scores keep the fixed order", () => {
		const unscored = HORNBOW.map(({ match: _, ...rest }) => rest);
		expect(groupsOf(unscored)).toEqual(["places", "creatures", "gear"]);
	});

	test("each group keeps the API's order and its limit", () => {
		const places = searchSections(HORNBOW, 1).find(
			(section) => section.group.id === "places"
		);
		expect(places?.results.map((result) => result.name)).toEqual([
			"Aggression Rewarded",
		]);
		const reversed = [
			hit("dojo", "Dojo", "Zeta", 2),
			hit("dojo", "Dojo", "Alpha", 1),
		];
		expect(
			searchSections(reversed, 6)[0]?.results.map((result) => result.name)
		).toEqual(["Zeta", "Alpha"]);
	});
});
