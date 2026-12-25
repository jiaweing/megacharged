/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import {
	byName,
	clearList,
	EMPTY_LIST,
	isPlain,
	type ListSpec,
	type ListState,
	narrowed,
	sameList,
	sortOf,
	togglePick,
	viewList,
} from "./list-view";

/* Made-up records only, no game data. */

interface Hat {
	name: string;
	new?: true;
	rarity: string;
	set?: string;
}

const HATS: Hat[] = [
	{ name: "Crème Hat 10", rarity: "Epic", set: "Bakery" },
	{ name: "Bubble Hat", new: true, rarity: "Basic", set: "Bubbles" },
	{ name: "Crème Hat 2", rarity: "Basic", set: "Bakery" },
	{ name: "Plain Hat", rarity: "Epic" },
];

const SPEC: ListSpec<Hat> = {
	fields: [
		{
			id: "rarity",
			label: "Rarity",
			rank: (rarity) => ["Epic", "Basic"].indexOf(rarity),
			valuesOf: (hat) => [hat.rarity],
		},
		{ id: "set", label: "Set", valuesOf: (hat) => (hat.set ? [hat.set] : []) },
		{
			flag: true,
			id: "new",
			label: "New",
			nameOf: () => "New only",
			valuesOf: (hat) => (hat.new ? ["yes"] : []),
		},
	],
	sorts: [
		{ id: "given", label: "As given" },
		{ compare: (a, b) => byName(a.name, b.name), id: "name", label: "A to Z" },
	],
	textOf: (hat) => `${hat.name} ${hat.set ?? ""}`,
};

const asked = (state: Partial<ListState>) =>
	viewList(HATS, SPEC, { ...EMPTY_LIST, ...state });
const names = (state: Partial<ListState>) =>
	asked(state).items.map((hat) => hat.name);
const options = (state: Partial<ListState>, id: string) =>
	asked(state)
		.facets.find((facet) => facet.id === id)
		?.options.map(({ count, name }) => `${name} ${count}`);

describe("the search of a list", () => {
	test("finds a part of a name in any case, with or without accents", () => {
		expect(names({ search: "bub" })).toEqual(["Bubble Hat"]);
		expect(names({ search: "CREME" })).toEqual(["Crème Hat 10", "Crème Hat 2"]);
	});

	test("takes words in any order, over the name and the set", () => {
		expect(names({ search: "10 bakery" })).toEqual(["Crème Hat 10"]);
	});

	test("finds nothing for words no record has", () => {
		expect(names({ search: "bakery helmet" })).toEqual([]);
	});

	test("spaces alone leave the list whole", () => {
		expect(names({ search: "  " })).toHaveLength(HATS.length);
		expect(narrowed({ picked: {}, search: "  " })).toBe(false);
	});
});

describe("the filters of a list", () => {
	test("fields narrow each other, picks of one field widen it", () => {
		expect(names({ picked: { rarity: ["Epic"], set: ["Bakery"] } })).toEqual([
			"Crème Hat 10",
		]);
		expect(names({ picked: { rarity: ["Epic", "Basic"] } })).toHaveLength(4);
	});

	test("work together with the search", () => {
		expect(names({ picked: { rarity: ["Basic"] }, search: "hat b" })).toEqual([
			"Bubble Hat",
			"Crème Hat 2",
		]);
	});

	test("every option says how many it would show, in its order", () => {
		expect(options({}, "rarity")).toEqual(["Epic 2", "Basic 2"]);
		expect(options({}, "new")).toEqual(["New only 1"]);
	});

	test("the other filters and the search count, a field's own picks do not", () => {
		const picked = { set: ["Bubbles"] };
		expect(options({ picked }, "set")).toEqual(["Bakery 2", "Bubbles 1"]);
		expect(options({ picked }, "rarity")).toEqual(["Basic 1"]);
		expect(options({ search: "creme" }, "set")).toEqual(["Bakery 2"]);
	});

	test("an option that leads nowhere is left out, a picked one stays", () => {
		const state = { picked: { rarity: ["Epic"], set: ["Bubbles"] } };
		expect(names(state)).toEqual([]);
		expect(options(state, "rarity")).toEqual(["Epic 0", "Basic 1"]);
		expect(options(state, "new")).toBeUndefined();
	});

	test("a field that tells no records apart is not offered", () => {
		const { facets } = viewList(
			[{ name: "One", rarity: "Epic" }],
			SPEC,
			EMPTY_LIST
		);
		expect(facets).toEqual([]);
	});

	test("a pick goes on and off, and clearing keeps the sort", () => {
		const on = togglePick({ ...EMPTY_LIST, sort: "name" }, "rarity", "Epic");
		expect(on.picked).toEqual({ rarity: ["Epic"] });
		expect(togglePick(on, "rarity", "Epic").picked).toEqual({});
		expect(clearList({ ...on, search: "hat" })).toEqual({
			picked: {},
			search: "",
			sort: "name",
		});
		expect(isPlain(clearList(on))).toBe(false);
		expect(isPlain(EMPTY_LIST)).toBe(true);
	});

	test("the order of the picks does not make another list", () => {
		const a = { picked: { rarity: ["Epic", "Basic"], set: [] }, search: "" };
		const b = { picked: { rarity: ["Basic", "Epic"] }, search: "" };
		expect(sameList(a, b)).toBe(true);
		expect(sameList(a, { ...b, search: "x" })).toBe(false);
	});
});

describe("the sorts of a list", () => {
	test("the first is the default, also for a name it does not have", () => {
		expect(names({})).toEqual(HATS.map((hat) => hat.name));
		expect(sortOf(SPEC, { ...EMPTY_LIST, sort: "nope" })?.id).toBe("given");
	});

	test("A to Z reads numbers as numbers and leaves the given list alone", () => {
		expect(names({ sort: "name" })).toEqual([
			"Bubble Hat",
			"Crème Hat 2",
			"Crème Hat 10",
			"Plain Hat",
		]);
		expect(HATS[0]?.name).toBe("Crème Hat 10");
	});
});
