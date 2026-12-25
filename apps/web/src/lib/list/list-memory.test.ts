/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { parseLists } from "./list-memory";

describe("the lists the browser keeps", () => {
	test("filters and sort come back", () => {
		const lists = { outfit: { picked: { rarity: ["Epic"] }, sort: "rarity" } };
		expect(parseLists(JSON.stringify(lists))).toEqual(lists);
	});

	test("anything else is left out", () => {
		expect(parseLists(null)).toEqual({});
		expect(parseLists("{cut")).toEqual({});
		expect(parseLists("[1]")).toEqual({});
		expect(
			parseLists(
				'{"a":7,"b":{"picked":{"rarity":[1,"Epic"],"set":"x"},"search":"q","sort":3}}'
			)
		).toEqual({ b: { picked: { rarity: ["Epic"] } } });
	});
});
