/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import type { StageGroup, StageMarker } from "./model";
import { markersOfGroup, markersOfRecord } from "./record-markers";

const marker = (id: string, g: string): StageMarker => ({
	cat: "monster",
	f: 0,
	g,
	id,
	label: id,
	x: 0,
	y: 0,
});

const group = (id: string, entry?: StageGroup["entry"]): StageGroup => ({
	cat: "monster",
	count: 1,
	entry,
	id,
	name: id,
	type: "monster",
});

const stage = {
	groups: [
		group("monster:slime", { kind: "monster", slug: "slime" }),
		group("boss:slime-king", { kind: "boss", slug: "slime-king" }),
		group("campaignBoss:slime-king", { kind: "boss", slug: "slime-king" }),
		group("landmark:Find Jax"),
	],
	markers: [
		marker("a", "monster:slime"),
		marker("b", "boss:slime-king"),
		marker("c", "monster:slime"),
		marker("d", "campaignBoss:slime-king"),
		marker("e", "landmark:Find Jax"),
	],
};

describe("markers of a group or a record", () => {
	test("a group's markers in map order", () => {
		expect(markersOfGroup(stage, "monster:slime")).toEqual(["a", "c"]);
		expect(markersOfGroup(stage, "nothing")).toEqual([]);
	});

	test("a record's markers across every group behind it", () => {
		expect(
			markersOfRecord(stage, { kind: "boss", slug: "slime-king" })
		).toEqual(["b", "d"]);
		expect(markersOfRecord(stage, { kind: "monster", slug: "slime" })).toEqual([
			"a",
			"c",
		]);
		expect(markersOfRecord(stage, { kind: "monster", slug: "none" })).toEqual(
			[]
		);
	});
});
