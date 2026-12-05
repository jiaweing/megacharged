/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { GROUPABLE, readCategories, readLink, writeLink } from "./model";

describe("the grouping choice in a map link", () => {
	test("a link without it leaves the choice to the reader", () => {
		expect(readLink({ a: "shrine-village" }).loose).toBeUndefined();
	});

	test("a link carries the categories shown ungrouped", () => {
		const query = writeLink({
			area: "shrine-village",
			loose: ["monster", "event"],
			off: ["chest"],
		});
		expect(query).toBe("a=shrine-village&off=chest&ng=monster%2Cevent");
		const back = readLink(Object.fromEntries(new URLSearchParams(query)));
		expect(back.loose).toEqual(["monster", "event"]);
		expect(back.off).toEqual(["chest"]);
	});

	test("nothing ungrouped leaves the link as it was", () => {
		expect(writeLink({ area: "shrine-village", loose: [], off: [] })).toBe(
			"a=shrine-village"
		);
	});

	test("unknown names in a link or in storage are dropped", () => {
		expect(readCategories("monster,dragons,,event")).toEqual([
			"monster",
			"event",
		]);
		expect(readCategories(null)).toEqual([]);
		expect(readLink({ ng: "nonsense" }).loose).toEqual([]);
	});

	test("bosses always keep their own pin", () => {
		expect(GROUPABLE).not.toContain("boss");
		expect(GROUPABLE).not.toContain("campaignBoss");
		expect(GROUPABLE).toContain("monster");
	});
});
