/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import {
	hasFilters,
	isCategoryOff,
	isOn,
	NO_FILTERS,
	parseFilters,
	revealThing,
	setCategory,
	setEverything,
	toggleThing,
} from "./filters";
import { CATEGORIES } from "./model";

describe("map filters, shared by every map", () => {
	test("a thing switched off stays off, and others stay on", () => {
		const filters = toggleThing(NO_FILTERS, "monster", "monster:imp");
		expect(isOn(filters, "monster", "monster:imp")).toBe(false);
		// A monster only found on another map is untouched.
		expect(isOn(filters, "monster", "monster:wolf")).toBe(true);
		expect(hasFilters(filters)).toBe(true);
		expect(hasFilters(toggleThing(filters, "monster", "monster:imp"))).toBe(
			false
		);
	});

	test("a category switched off is off everywhere, and one thing can come back alone", () => {
		const off = setCategory(NO_FILTERS, "boss", false);
		expect(isCategoryOff(off, "boss")).toBe(true);
		expect(isOn(off, "boss", "boss:any")).toBe(false);
		const one = revealThing(off, "boss", "boss:slayer");
		expect(isCategoryOff(one, "boss")).toBe(false);
		expect(isOn(one, "boss", "boss:slayer")).toBe(true);
		// Bosses only found on other maps stay off.
		expect(isOn(one, "boss", "boss:other")).toBe(false);
		expect(setCategory(one, "boss", true)).toEqual(NO_FILTERS);
	});

	test("show all and hide all", () => {
		const off = setEverything(false);
		expect(CATEGORIES.every((cat) => isCategoryOff(off, cat))).toBe(true);
		expect(setEverything(true)).toEqual(NO_FILTERS);
	});

	test("saved filters survive a round trip and junk is dropped", () => {
		const filters = toggleThing(
			setCategory(NO_FILTERS, "event", false),
			"monster",
			"monster:imp"
		);
		expect(parseFilters(JSON.stringify(filters))).toEqual(filters);
		expect(parseFilters("not json")).toEqual(NO_FILTERS);
		expect(parseFilters(null)).toEqual(NO_FILTERS);
		expect(
			parseFilters(
				JSON.stringify({
					boss: { ids: "x" },
					monster: { ids: ["monster:imp", 4], only: false },
					nope: { ids: [], only: true },
				})
			)
		).toEqual({ monster: { ids: ["monster:imp"], only: false } });
	});
});
