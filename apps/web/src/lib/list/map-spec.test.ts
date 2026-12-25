/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import type { Atlas, AtlasArea } from "@/lib/map/model";

import { EMPTY_LIST, type ListState, viewList } from "./list-view";
import { AZ_SORT, MAP_SPEC, mapEntries } from "./map-spec";

/* A made-up atlas, no game data. */

const area = (name: string, variant?: string): AtlasArea => {
	const slug = [name, variant].filter(Boolean).join("-").toLowerCase();
	return { key: slug, name, slug, thumbUrl: "", variant };
};

const ATLAS: Pick<Atlas, "campaigns" | "worlds"> = {
	campaigns: [{ links: [], name: "Long Road", slug: "road", stops: [] }],
	worlds: [
		{
			areas: [area("Meadow", "Tutorial"), area("Meadow"), area("Brook")],
			name: "Green World",
			slug: "green",
		},
		{ areas: [area("Cliffs")], name: "Red World", slug: "red" },
	],
};

const view = (state: Partial<ListState>) =>
	viewList(mapEntries(ATLAS), MAP_SPEC, { ...EMPTY_LIST, ...state });
const params = (state: Partial<ListState>) =>
	view(state).items.map(({ param }) => param);

describe("the maps of the picker", () => {
	test("by world: the story map, then each world with its copies last", () => {
		expect(params({})).toEqual([
			"campaign:road",
			"meadow",
			"brook",
			"meadow-tutorial",
			"cliffs",
		]);
	});

	test("A to Z: the story map stays on top", () => {
		expect(params({ sort: AZ_SORT })).toEqual([
			"campaign:road",
			"brook",
			"cliffs",
			"meadow",
			"meadow-tutorial",
		]);
	});

	test("a map is found by a part of its name or its world's", () => {
		expect(params({ search: "clif" })).toEqual(["cliffs"]);
		expect(params({ search: "red" })).toEqual(["cliffs"]);
		expect(params({ search: "story" })).toEqual(["campaign:road"]);
		expect(params({ search: "nowhere" })).toEqual([]);
	});

	test("world and type filters work together", () => {
		expect(params({ picked: { type: ["copy"] } })).toEqual(["meadow-tutorial"]);
		expect(
			params({ picked: { type: ["area"], world: ["Green World"] } })
		).toEqual(["meadow", "brook"]);
		expect(
			view({}).facets.map(({ options }) =>
				options.map(({ count, name }) => `${name} ${count}`)
			)
		).toEqual([
			["Green World 3", "Red World 1"],
			["Story map 1", "Regular areas 3", "Story and tutorial copies 1"],
		]);
	});
});
