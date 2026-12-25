/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { ENTITY_KINDS } from "@mocodb/game-data/kinds";

import { kindFields } from "./kind-spec";
import {
	addressOf,
	LIST_PARAMS,
	readListSearch,
	splitQuery,
	writeList,
} from "./list-address";
import { EMPTY_LIST } from "./list-view";

const FIELDS = ["rarity", "collection"];

describe("a list in the address", () => {
	test("comes back as it was written", () => {
		const state = {
			picked: { collection: ["Paper & Ink"], rarity: ["Epic", "Basic"] },
			search: "crème hat",
			sort: "rarity",
		};
		expect(readListSearch(`?${writeList(state)}`, FIELDS)).toEqual(state);
	});

	test("the plain list writes nothing", () => {
		expect(writeList(EMPTY_LIST)).toBe("");
		expect(writeList({ picked: {}, search: "  " })).toBe("");
		expect(readListSearch("", FIELDS)).toEqual(EMPTY_LIST);
	});

	test("reads only the fields the list has", () => {
		expect(readListSearch("?weapon=Bow&rarity=Epic", FIELDS).picked).toEqual({
			rarity: ["Epic"],
		});
	});

	test("cuts a text nobody types", () => {
		const { search } = readListSearch(`?search=${"a".repeat(500)}`, FIELDS);
		expect(search).toHaveLength(80);
	});

	test("leaves the map's own part word for word", () => {
		expect(splitQuery("?area=x&at=1,2,3&rarity=Epic&sort=name")).toEqual({
			list: "rarity=Epic&sort=name",
			map: "area=x&at=1,2,3",
		});
		expect(addressOf("/db/outfits", "area=x&at=1,2,3", "rarity=Epic")).toBe(
			"/db/outfits?area=x&at=1,2,3&rarity=Epic"
		);
		expect(addressOf("/db/outfits", "", "")).toBe("/db/outfits");
	});

	test("every filter of every kind has its name there", () => {
		for (const kind of ENTITY_KINDS) {
			for (const field of kindFields(kind)) {
				expect(LIST_PARAMS.has(field)).toBe(true);
			}
		}
	});
});
