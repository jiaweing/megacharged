import { describe, expect, test } from "bun:test";

import { DEFAULT_SETTINGS, foundKey, parseFound, parseSettings } from "./found";

const place = {
	code: 3,
	ground: {},
	h: 10,
	name: "Shrine Village",
	param: "shrine-village",
	w: 10,
	x: 0,
	y: 0,
};

describe("found marks", () => {
	test("a marker on its own map goes by the map and its id", () => {
		expect(foundKey({ param: "shrine-village" }, { id: "m12" })).toBe(
			"shrine-village|m12"
		);
	});

	test("a marker on a story map goes by its own area, like on that area's map", () => {
		const story = { param: "campaign:dragonling", places: [place] };
		expect(foundKey(story, { id: "3-m12", p: 0 })).toBe("shrine-village|m12");
	});

	test("a story marker without the area's number keeps its id", () => {
		const story = { param: "campaign:dragonling", places: [place] };
		expect(foundKey(story, { id: "m12", p: 0 })).toBe("shrine-village|m12");
	});

	test("saved marks that are not a list of names are dropped", () => {
		expect(parseFound('["a|1","b|2"]')).toEqual(["a|1", "b|2"]);
		expect(parseFound('["a|1",4,null]')).toEqual(["a|1"]);
		expect(parseFound('{"a":1}')).toEqual([]);
		expect(parseFound("not json")).toEqual([]);
		expect(parseFound(null)).toEqual([]);
	});
});

describe("map settings", () => {
	test("nothing saved gives the usual settings", () => {
		expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
		expect(parseSettings("not json")).toEqual(DEFAULT_SETTINGS);
		expect(parseSettings("[]")).toEqual(DEFAULT_SETTINGS);
	});

	test("a saved choice is kept and the rest stay usual", () => {
		expect(parseSettings('{"grouped":false}')).toEqual({
			...DEFAULT_SETTINGS,
			grouped: false,
		});
		expect(parseSettings('{"names":true,"hideFound":"yes"}')).toEqual({
			...DEFAULT_SETTINGS,
			names: true,
		});
	});
});
