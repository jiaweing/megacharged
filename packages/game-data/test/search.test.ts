import { describe, expect, test } from "bun:test";

import {
	editDistance,
	fuzzyBudget,
	rankSearch,
	searchWords,
} from "../src/search";
import { LIVE_RECORDS } from "./search-records";

const namesFor = (query: string): string[] =>
	rankSearch(query, LIVE_RECORDS).map((record) => record.name);

describe("a name typed with a letter off", () => {
	test.each([
		["two letters swapped", "beetel queen", "Beetle Queen"],
		[
			"two letters swapped in the second word",
			"chaos smahser",
			"Chaos Smasher",
		],
		["a letter dropped", "beetle quen", "Beetle Queen"],
		["a letter dropped", "gluton", "Glutton"],
		["a letter added", "devourrer", "Devourer"],
		["a wrong letter", "berzerker", "Berserker"],
		["a wrong letter", "incinerater", "Incinerator"],
		["a slip in each word", "grand librarain", "Grand Librarian"],
		["a slip in one of two words", "lazer master", "Laser Master"],
	])("%s: %p finds %p first", (_, query, name) => {
		expect(namesFor(query)[0]).toBe(name);
	});

	test("the names it was meant for still come first when typed right", () => {
		expect(namesFor("glutton")[0]).toBe("Glutton");
		expect(namesFor("grand librarian")[0]).toBe("Grand Librarian");
	});
});

describe("ranking", () => {
	test("exact names come before ones a letter off", () => {
		const smasher = namesFor("smasher");
		expect(smasher.slice(0, 3)).toEqual([
			"Smasher",
			"Bone Smasher",
			"Chaos Smasher",
		]);
		expect(smasher.indexOf("Slasher")).toBeGreaterThan(2);
		expect(namesFor("slasher")[0]).toBe("Slasher");
	});

	test('"sh" finds only names with a word starting "sh", those starting with it first', () => {
		const names = namesFor("sh");
		expect(names.length).toBeGreaterThan(0);
		expect(names).not.toContain("Angry Root");
		expect(names).not.toContain("Arrowcat");
		for (const name of names) {
			expect(searchWords(name).some((word) => word.startsWith("sh"))).toBe(
				true
			);
		}
		const starts = names.map((name) => name.toLowerCase().startsWith("sh"));
		const firstLater = starts.indexOf(false);
		expect(firstLater).toBeGreaterThan(0);
		expect(starts.slice(firstLater)).not.toContain(true);
		expect(names.slice(0, 3)).toEqual(["Shaman", "Shiver", "Shrine Village"]);
	});

	test("short words are never matched with a letter off", () => {
		expect(namesFor("nub")).toEqual([]);
		expect(namesFor("nib")).toEqual(["Nib"]);
	});

	test("every word of the query has to match", () => {
		expect(namesFor("beetle captain")).toEqual(["Beetle Captain"]);
	});

	test("names come before records found by their other words", () => {
		// Many beetle creatures carry "beetle" only in their game keys.
		const beetle = namesFor("beetle");
		expect(beetle.slice(0, 2)).toEqual(["Beetle Captain", "Beetle Queen"]);
		expect(beetle).toContain("Bug Lord");
	});

	test("nonsense finds nothing", () => {
		expect(namesFor("zzqx")).toEqual([]);
		expect(namesFor("   ")).toEqual([]);
	});
});

describe("edit distance", () => {
	test("counts a swap of neighbours as one", () => {
		expect(editDistance("beetel", "beetle", 2)).toBe(1);
		expect(editDistance("quen", "queen", 1)).toBe(1);
		expect(editDistance("smasher", "slasher", 1)).toBe(1);
		expect(editDistance("kitten", "sitting", 3)).toBe(3);
	});

	test("stops past its limit", () => {
		expect(editDistance("zzqx", "queen", 1)).toBe(2);
		expect(editDistance("ab", "abcdef", 2)).toBe(3);
	});

	test("allows one letter off from 4 letters and two from 8", () => {
		expect([3, 4, 7, 8, 12].map(fuzzyBudget)).toEqual([0, 1, 1, 2, 2]);
	});
});
