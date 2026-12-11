import { describe, expect, test } from "bun:test";

import { questWords, stepObjectives } from "./quest-words";

describe("questline words", () => {
	test("counts and XP read as a player says them", () => {
		expect(questWords("5 x Merch Credits")).toBe("5 Merch Credits");
		expect(questWords("10000 XP")).toBe("10,000 XP");
		expect(questWords("Cluckaboo – Glintwing")).toBe("Cluckaboo – Glintwing");
	});

	test("script-only objectives and ones the text says are left out", () => {
		expect(
			stepObjectives("Collect 20 Spirit Bat", ["20 x Spirit Bat"])
		).toEqual([]);
		expect(
			stepObjectives("Search for Jax", [
				"Meet generic interactionpoint findjax",
				"talk",
				"unlock",
			])
		).toEqual([]);
		expect(
			stepObjectives("Rescue Hefty Spirits", [
				"Clear Chaos Fog 9",
				"1 x Jax Resources",
			])
		).toEqual(["Clear Chaos Fog 9", "1 Jax Resources"]);
	});
});
