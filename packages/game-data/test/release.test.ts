import { expect, test } from "bun:test";

import {
	allowlistEntryProblems,
	isAllowlisted,
	NOT_LIVE_NAME,
	parseAllowlist,
	releaseAllowlist,
} from "../src/release";

/* Made-up entries; the shipped allowlist is checked as a whole at the end. */

const VALID = {
	key: "example_area",
	kind: "area",
	note: "Named in the patch notes of an example update",
	source: "https://supercell.com/en/games/moco/blog/example",
};

test("accepts an entry that names an official source", () => {
	expect(allowlistEntryProblems(VALID)).toEqual([]);
	expect(parseAllowlist({ entries: [VALID] })).toHaveLength(1);
	expect(
		allowlistEntryProblems({
			...VALID,
			source: "https://play.google.com/store/apps/details?id=example",
		})
	).toEqual([]);
});

test("rejects an entry without an official https source", () => {
	const sources = [
		undefined,
		"",
		"not a link",
		"http://supercell.com/en/games/moco/",
		"https://example.com/leak",
		"https://supercell.com.example.com/blog",
		"https://notsupercell.com/blog",
	];
	for (const source of sources) {
		expect(allowlistEntryProblems({ ...VALID, source })).toHaveLength(1);
	}
});

test("rejects an entry with a missing note, key or kind", () => {
	expect(allowlistEntryProblems({ ...VALID, note: " " })).toEqual([
		"missing note",
	]);
	expect(allowlistEntryProblems({ ...VALID, key: "" })).toEqual([
		"missing key",
	]);
	expect(allowlistEntryProblems({ ...VALID, kind: "dragon" })).toEqual([
		"unknown kind dragon",
	]);
	expect(allowlistEntryProblems("example_area")).toEqual([
		"entry is not an object",
	]);
});

test("refuses to load a list with a bad entry", () => {
	expect(() =>
		parseAllowlist({ entries: [VALID, { ...VALID, source: "" }] })
	).toThrow("release allowlist entry 1");
	expect(() => parseAllowlist({})).toThrow("entries array");
});

test("matches allowlisted entities by kind and key", () => {
	const list = parseAllowlist({ entries: [VALID] });
	expect(isAllowlisted("area", "example_area", list)).toBe(true);
	expect(isAllowlisted("rift", "example_area", list)).toBe(false);
	expect(isAllowlisted("area", "other_area", list)).toBe(false);
});

test("the shipped allowlist is valid", () => {
	for (const entry of releaseAllowlist) {
		expect(allowlistEntryProblems(entry)).toEqual([]);
	}
});

test("spots names the developers use for content that is not live", () => {
	for (const name of ["boss_test", "Debug Arena", "wip-map", "dpstest_2"]) {
		expect(NOT_LIVE_NAME.test(name)).toBe(true);
	}
	for (const name of ["Contest Hall", "Temple Ruins", "Oldtown", "Latest"]) {
		expect(NOT_LIVE_NAME.test(name)).toBe(false);
	}
});
