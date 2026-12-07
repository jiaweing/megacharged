import { describe, expect, it } from "bun:test";

import { factSheets } from "./fact-sheets";
import type { Fact } from "./model";

const health = (value: string): Fact[] => [{ label: "Health", value }];

describe("factSheets", () => {
	it("keeps each distinct sheet once and points equal facts at one index", () => {
		const { sheetOf, sheets } = factSheets();
		expect(sheetOf(health("100"))).toBe(0);
		expect(sheetOf(health("200"))).toBe(1);
		expect(sheetOf(health("100"))).toBe(0);
		expect(sheetOf([])).toBe(2);
		expect(sheets).toEqual([health("100"), health("200"), []]);
	});

	it("starts empty for each stage", () => {
		expect(factSheets().sheets).toEqual([]);
	});
});
