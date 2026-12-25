/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { EntitySummary } from "@mocodb/game-data/api";

import { LIST_PAGE, listSeed } from "./list-seed";

/* Made-up records only, no game data. */

const OUTFITS = Array.from({ length: LIST_PAGE * 3 }, (_, index) => ({
	collection: index % 2 ? "Odd Set" : "Even Set",
	key: `o${index}`,
	kind: "outfit",
	name: `Outfit ${index + 1}`,
	rarity: index > LIST_PAGE * 2 ? "Epic" : "Basic",
	slug: `outfit-${index + 1}`,
	stats: [],
})) as EntitySummary[];

describe("the first cards a list page is sent with", () => {
	test("the plain list starts at its start", () => {
		const seed = listSeed("outfit", OUTFITS);
		expect(seed.items).toHaveLength(LIST_PAGE);
		expect(seed.matches).toBe(OUTFITS.length);
		expect(seed.filters).toBe(true);
	});

	test("a shared link finds an outfit far past the first page", () => {
		const seed = listSeed("outfit", OUTFITS, { search: "outfit 140" });
		expect(seed.items.map(({ slug }) => slug)).toEqual(["outfit-140"]);
		expect(seed.total).toBe(OUTFITS.length);
	});

	test("and one by its rarity and collection", () => {
		const seed = listSeed("outfit", OUTFITS, {
			collection: "Odd Set",
			rarity: "Epic",
		});
		expect(seed.matches).toBeGreaterThan(0);
		expect(seed.items).toHaveLength(seed.matches);
		expect(
			seed.items.every(
				(item) => item.collection === "Odd Set" && item.rarity === "Epic"
			)
		).toBe(true);
	});

	test("nothing found sends no cards", () => {
		const seed = listSeed("outfit", OUTFITS, { search: "no such outfit" });
		expect([seed.items.length, seed.matches]).toEqual([0, 0]);
	});
});
