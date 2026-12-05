import { expect, test } from "bun:test";

import {
	type NamedItem,
	resolveSameNames,
	timeLabel,
} from "../src/import/same-names";

/* Made-up items. */

const item = (key: string, name: string, extra: Partial<NamedItem> = {}) => ({
	key,
	name,
	release: { released: true, rule: "fixture" },
	...extra,
});

test("without labels the first item of a name is kept and the rest hidden", () => {
	const items = [item("a", "Cave"), item("b", "cave "), item("c", "Hill")];
	resolveSameNames(items);
	expect(items.map((i) => i.release.rule)).toEqual([
		"fixture",
		"hidden: same name and game flags as a",
		"fixture",
	]);
	expect(items.map((i) => i.variant)).toEqual([
		undefined,
		undefined,
		undefined,
	]);
});

test("the item with the stronger proof is kept over an earlier one", () => {
	const items = [item("early", "Cave"), item("proven", "Cave", { rank: 1 })];
	resolveSameNames(items);
	expect(items.map((i) => i.release.released)).toEqual([false, true]);
});

test("labels from game flags become variants, and equal labels are copies", () => {
	const items = [
		item("base", "Cave"),
		item("t1", "Cave"),
		item("t1-copy", "Cave"),
		item("t2", "Cave"),
	];
	resolveSameNames(items, () => ["", "Tier 1", "Tier 1", "Tier 2"]);
	expect(items.map((i) => [i.release.released, i.variant])).toEqual([
		[true, undefined],
		[true, "Tier 1"],
		[false, undefined],
		[true, "Tier 2"],
	]);
});

test("a label is not shown when only one item of the name is left", () => {
	const items = [item("a", "Cave"), item("b", "Cave")];
	resolveSameNames(items, () => ["Tier 1", "Tier 1"]);
	expect(items.map((i) => i.variant)).toEqual([undefined, undefined]);
});

test("hidden items take no part", () => {
	const hidden = item("hidden", "Cave", {
		release: { released: false, rule: "hidden: Disabled" },
	});
	const items = [hidden, item("shown", "Cave")];
	resolveSameNames(items);
	expect(items.map((i) => i.release.rule)).toEqual([
		"hidden: Disabled",
		"fixture",
	]);
});

test("time limits read as minutes or seconds", () => {
	expect(timeLabel(180)).toBe("3 min");
	expect(timeLabel(45)).toBe("45 s");
	expect(timeLabel(0)).toBeUndefined();
	expect(timeLabel(undefined)).toBeUndefined();
});
