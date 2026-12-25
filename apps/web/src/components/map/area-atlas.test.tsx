/// <reference types="bun" />
import { afterEach, beforeEach, expect, test } from "bun:test";
import { act } from "react";
import type { Root } from "react-dom/client";

import type { Atlas, AtlasArea } from "@/lib/map/model";
import { fire, installDom, placeAt, type TestDom } from "@/test/dom";

/* The map picker's search and keys, over a made-up atlas. */

const area = (name: string): AtlasArea => ({
	key: name,
	name,
	slug: name.toLowerCase(),
	thumbUrl: "",
});

const ATLAS: Atlas = {
	campaigns: [],
	worlds: [
		{
			areas: [area("Meadow"), area("Brook")],
			name: "Green World",
			slug: "green",
		},
		{ areas: [area("Cliffs")], name: "Red World", slug: "red" },
	],
};

let dom: TestDom;
let root: Root;
let picked: string[];

beforeEach(async () => {
	dom = installDom();
	// linkedom keeps no focus of its own.
	let active: Element = dom.document.body;
	Object.defineProperty(dom.document, "activeElement", {
		configurable: true,
		get: () => active,
	});
	dom.window.HTMLElement.prototype.focus = function focus() {
		active = this;
	};
	picked = [];
	const { createRoot } = await import("react-dom/client");
	const { AreaAtlas } = await import("./area-atlas");
	root = createRoot(dom.container);
	await act(async () =>
		root.render(
			<AreaAtlas
				atlas={ATLAS}
				current="cliffs"
				onClose={() => undefined}
				onPick={(slug) => picked.push(slug)}
			/>
		)
	);
});

afterEach(async () => {
	await act(async () => root.unmount());
});

const box = () =>
	dom.container.querySelector("[data-list-search]") as HTMLInputElement;
const cards = () => [
	...dom.container.querySelectorAll<HTMLElement>("[data-pick]"),
];
const named = (text: string) =>
	cards().find((card) => card.textContent?.includes(text)) as HTMLElement;
const press = (target: Element, key: string) =>
	act(async () => fire(target, "keydown", { key }));
const button = (text: string) =>
	[...dom.container.querySelectorAll("button")].find(
		(item) => item.textContent === text
	) as HTMLElement;

/** React takes linkedom for a browser without input events and fails on one: the box's own handlers are called here. */
const tell = (handler: "onChange" | "onKeyDown", event: object) =>
	act(async () => {
		const props = Object.entries(box()).find(([name]) =>
			name.startsWith("__reactProps$")
		)?.[1] as Record<string, (event: object) => void>;
		props[handler]?.(event);
	});
const type = (text: string) => tell("onChange", { target: { value: text } });
const boxKey = (key: string) =>
	tell("onKeyDown", {
		key,
		nativeEvent: {},
		preventDefault: () => undefined,
		stopPropagation: () => undefined,
	});

test("opens on the map on screen", () => {
	expect(cards()).toHaveLength(3);
	expect(dom.document.activeElement).toBe(named("Cliffs"));
});

test("typing narrows the list and Enter opens its first map", async () => {
	await boxKey("Enter");
	expect(picked).toEqual([]);
	await type("broo");
	expect(cards()).toHaveLength(1);
	await boxKey("Enter");
	expect(picked).toEqual(["brook"]);
});

test("Escape empties the search first", async () => {
	await type("broo");
	await boxKey("Escape");
	expect(cards()).toHaveLength(3);
});

test("the arrows go between the search and the maps left", async () => {
	await type("green");
	for (const card of cards()) {
		placeAt(card, 100, 50);
	}
	box().focus();
	await boxKey("ArrowDown");
	expect(dom.document.activeElement).toBe(named("Meadow"));
	await press(named("Meadow"), "ArrowRight");
	expect(dom.document.activeElement).toBe(named("Brook"));
	await press(named("Brook"), "ArrowUp");
	expect(dom.document.activeElement).toBe(box());
});

test("a letter on a map goes to the search", async () => {
	await press(named("Cliffs"), "m");
	expect(dom.document.activeElement).toBe(box());
});

test("nothing found says so and offers to clear", async () => {
	await type("castle");
	expect(cards()).toHaveLength(0);
	expect(dom.container.textContent).toContain("No maps match.");
	await act(async () => fire(button("Clear search and filters"), "click"));
	expect(cards()).toHaveLength(3);
	expect(dom.document.activeElement).toBe(box());
});

test("the filters unfold with their counts and narrow the list", async () => {
	await act(async () => fire(button("Filters"), "click"));
	await act(async () => fire(button("Red World1"), "click"));
	expect(cards().map((card) => card.textContent)).toEqual(["Cliffs"]);
	await act(async () => fire(button("Clear all"), "click"));
	await act(async () => fire(button("A to Z"), "click"));
	expect(cards().map((card) => card.textContent)).toEqual([
		"BrookGreen World",
		"CliffsRed World",
		"MeadowGreen World",
	]);
});
