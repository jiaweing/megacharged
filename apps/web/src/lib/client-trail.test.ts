/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { TRAIL_MAX, type TrailFields, tidyTrail } from "./client-trail";

const TRAIL: TrailFields = {
	breadcrumbs: [
		{ ago: 41.2, at: "/db/bosses", step: "page" },
		{ ago: 30, at: "campaign:story", step: "map" },
		{ ago: 12.5, at: "boss/big-red", step: "record" },
		{ ago: 2, chars: 5, results: 12, step: "search" },
	],
	layers: ["boss", "chaosFog"],
	map: "campaign:story",
	record: "boss/big-red",
};

describe("tidyTrail", () => {
	test("keeps a whole trail as it was sent", () => {
		expect(tidyTrail({ ...TRAIL })).toEqual(TRAIL);
	});

	test("a report from before the trail has none of its fields", () => {
		expect(tidyTrail({})).toEqual({});
		expect(tidyTrail({ breadcrumbs: [], layers: [] })).toEqual({});
	});

	test("leaves out fields of the wrong type or shape", () => {
		expect(
			tidyTrail({
				breadcrumbs: "page",
				layers: { boss: true },
				map: "<script>",
				record: "boss",
			})
		).toEqual({});
		expect(tidyTrail({ map: 7, record: `boss/${"x".repeat(200)}` })).toEqual(
			{}
		);
		expect(tidyTrail({ layers: ["boss", 4, "a b", "x".repeat(31)] })).toEqual({
			layers: ["boss"],
		});
	});

	test("leaves out odd steps and anything extra in a step", () => {
		const { breadcrumbs } = tidyTrail({
			breadcrumbs: [
				null,
				"page",
				{ at: "/", step: "page" },
				{ ago: -1, at: "/", step: "page" },
				{ ago: 1, at: "not a path", step: "page" },
				{ ago: 1, at: "/", step: "bought" },
				{ ago: 1, step: "search" },
				{ ago: 1, chars: 4, query: "what was typed", step: "search" },
				{ ago: 0.5, at: "/", note: "extra", step: "page" },
			],
		});
		expect(breadcrumbs).toEqual([
			{ ago: 1, chars: 4, step: "search" },
			{ ago: 0.5, at: "/", step: "page" },
		]);
		expect(JSON.stringify(breadcrumbs)).not.toContain("typed");
	});

	test("caps the steps at the newest and the layers at a fixed count", () => {
		const trail = tidyTrail({
			breadcrumbs: Array.from({ length: 50 }, (_, index) => ({
				ago: 50 - index,
				at: `/page-${index}`,
				step: "page",
			})),
			layers: Array.from({ length: 50 }, () => "boss"),
		});
		expect(trail.breadcrumbs).toHaveLength(TRAIL_MAX);
		expect(trail.breadcrumbs?.at(-1)).toEqual({
			ago: 1,
			at: "/page-49",
			step: "page",
		});
		expect(trail.layers).toHaveLength(32);
	});
});
