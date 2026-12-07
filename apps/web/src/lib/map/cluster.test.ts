/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import {
	bubbleReach,
	CLUSTER_FAR_PX,
	CLUSTER_NEAR_PX,
	type Mergeable,
	mergeBySeed,
} from "./cluster";

interface Item extends Mergeable {
	id: string;
}

const at = (
	id: string,
	x: number,
	y: number,
	rank = 50,
	keep = false
): Item => ({
	count: 1,
	id,
	keep,
	rank,
	x,
	y,
});

const ids = (groups: Item[][]) => groups.map((group) => group.map((i) => i.id));

describe("mergeBySeed", () => {
	test("merges what is within reach of a seed and leaves the rest alone", () => {
		const groups = mergeBySeed(
			[at("a", 0, 0), at("b", 1, 1), at("c", 2, 0), at("far", 40, 40)],
			() => 2.5,
			2.5
		);
		expect(ids(groups)).toEqual([["a", "b", "c"], ["far"]]);
	});

	test("the most important thing seeds first and leads its group", () => {
		const groups = mergeBySeed(
			[at("chest", 0, 0, 80), at("boss", 3, 0, 10), at("chest2", 6, 0, 80)],
			() => 3.5,
			3.5
		);
		expect(ids(groups)).toEqual([["boss", "chest", "chest2"]]);
	});

	test("finds neighbours across grid cells", () => {
		expect(
			mergeBySeed([at("a", 3.9, 3.9), at("b", 4.1, 4.1)], () => 4, 4)
		).toHaveLength(1);
	});

	test("reach can differ per pair, as pins differ in size", () => {
		const groups = mergeBySeed(
			[at("big", 0, 0, 10), at("near", 2, 0), at("far", 3.5, 0)],
			(_, other) => (other.id === "near" ? 2 : 3),
			3
		);
		expect(ids(groups)).toEqual([["big", "near"], ["far"]]);
	});

	test("kept things never merge, as seed or as member", () => {
		const groups = mergeBySeed(
			[at("picked", 0, 0, 10, true), at("a", 0.5, 0), at("b", 1, 0)],
			() => 2,
			2
		);
		expect(ids(groups)).toEqual([["picked"], ["a", "b"]]);
	});

	test("the same input always gives the same groups", () => {
		const items = Array.from({ length: 200 }, (_, i) =>
			at(`m${i}`, (i * 7.3) % 50, (i * 3.1) % 40)
		);
		expect(ids(mergeBySeed(items, () => 3, 3))).toEqual(
			ids(mergeBySeed(items, () => 3, 3))
		);
	});

	test("no reach, nothing merges", () => {
		expect(
			mergeBySeed([at("a", 0, 0), at("b", 0, 0)], () => 0, 0)
		).toHaveLength(2);
	});
});

describe("count bubble reach", () => {
	test("narrows from far to near, in screen pixels", () => {
		expect(bubbleReach(2) * 2).toBeCloseTo(CLUSTER_FAR_PX);
		expect(bubbleReach(16) * 16).toBeCloseTo(CLUSTER_NEAR_PX);
		expect(bubbleReach(8) * 8).toBeLessThan(CLUSTER_FAR_PX);
		expect(bubbleReach(0)).toBe(0);
	});
});
