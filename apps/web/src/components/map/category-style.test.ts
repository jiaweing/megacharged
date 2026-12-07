/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { CATEGORIES, isZoneCategory } from "@/lib/map/model";

import { CATEGORY_STYLE } from "./category-style";
import { ZONE_KIND_CLASS } from "./zone-layer";

const ZONE_STROKE = /^var\(--zone-[a-z]+-stroke\)$/;
const ZONE_INK = /^var\(--zone-[a-z]+-ink\)$/;

describe("legend table", () => {
	test("every marker type on the map has a legend row, zones included", () => {
		expect(Object.keys(CATEGORY_STYLE).sort()).toEqual([...CATEGORIES].sort());
		for (const cat of CATEGORIES) {
			expect(CATEGORY_STYLE[cat].plural.length).toBeGreaterThan(0);
		}
		expect(
			CATEGORIES.filter(isZoneCategory).map((cat) => CATEGORY_STYLE[cat].plural)
		).toEqual(["Chaos fog areas", "Quest areas", "Safe areas"]);
	});

	test("zone rows take their colours from the zone stylesheet, so legend and map match", () => {
		for (const cat of CATEGORIES.filter(isZoneCategory)) {
			expect(CATEGORY_STYLE[cat].color).toMatch(ZONE_STROKE);
			expect(CATEGORY_STYLE[cat].ink).toMatch(ZONE_INK);
		}
		expect(Object.values(ZONE_KIND_CLASS)).toEqual([
			"moco-zone-chaos-fog",
			"moco-zone-quest-area",
			"moco-zone-safe-zone",
		]);
	});
});
