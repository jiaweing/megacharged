/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { clusterRuleOf } from "./marker-types";
import { readCategories, readLink, writeLink } from "./model";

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
		expect(clusterRuleOf("boss").mode).toBe("lead");
		expect(clusterRuleOf("campaignBoss").mode).toBe("lead");
		expect(clusterRuleOf("monster").mode).toBe("spawn");
	});
});

describe("things switched off one by one in a map link", () => {
	test("each id rides in its own xo parameter and comes back whole", () => {
		const ids = [
			"boss:TID_DRAGONLING_BOSS_MEDIUM_OPEN",
			"monster:Spirit Frenzy, Night!",
		];
		const query = writeLink({
			area: "tangled-tunnels",
			off: [],
			offItems: ids,
		});
		const params = new URLSearchParams(query);
		expect(params.getAll("xo")).toEqual(ids);
		const query2: Record<string, string[]> = { xo: params.getAll("xo") };
		expect(readLink(query2).offItems).toEqual(ids);
	});

	test("a link without them has none", () => {
		expect(readLink({ a: "tangled-tunnels" }).offItems).toBeUndefined();
		expect(readLink({ a: "tangled-tunnels", xo: "" }).offItems).toBeUndefined();
	});
});

describe("the jobs tab in a map link", () => {
	test("a link opens the map's daily jobs", () => {
		const query = writeLink({ area: "temples-edge", off: [], tab: "jobs" });
		expect(query).toBe("a=temples-edge&t=jobs");
		expect(readLink({ a: "temples-edge", t: "jobs" }).tab).toBe("jobs");
	});

	test("any other tab in a link opens the legend", () => {
		expect(readLink({ a: "temples-edge", t: "legend" }).tab).toBeUndefined();
		expect(readLink({ a: "temples-edge" }).tab).toBeUndefined();
	});
});
