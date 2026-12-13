/**
 * Property tests (tear) of the map's address: whatever the screen shows, the
 * address it writes reads back to the same screen, through a real URL as a
 * browser keeps it. A failure prints a `PBT_REPLAY=tpbt1_…` line that
 * reruns it.
 */

import { expect } from "bun:test";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/bun";
import { ENTITY_KINDS } from "@mocodb/game-data/kinds";

import {
	type PanelRoute,
	panelPath,
	readPanelPath,
} from "../screen/panel-path";
import { CATEGORIES, type LinkState, readLink, writeLink } from "./model";

/** Names with the characters an address has to escape. */
const name = gen.oneOf(
	gen.string({ charset: "alphanumeric", maxLength: 6, minLength: 1 }),
	gen.constantFrom(
		"big-red",
		"a b",
		"a+b",
		"50%",
		"x/y",
		"q?a=1",
		"#1",
		"é",
		"o'neil",
		"a,b",
		"&",
		"%2F"
	)
);
const categories = gen.uniqueArray(gen.constantFrom(...CATEGORIES), {
	maxLength: 4,
});
const coordinate = gen
	.int({ max: 40_000, min: -40_000 })
	.map((tenths) => tenths / 10);
const zoom = gen
	.int({ max: 800, min: 1 })
	.map((hundredths) => hundredths / 100);

const link = gen.record({
	area: gen.option(name, { nil: undefined }),
	focus: gen.option(name, { nil: undefined }),
	loose: gen.option(
		categories.filter((list) => list.length > 0),
		{ nil: undefined }
	),
	marker: gen.option(name, { nil: undefined }),
	off: categories,
	offItems: gen.option(gen.array(name, { maxLength: 3, minLength: 1 }), {
		nil: undefined,
	}),
	view: gen.option(gen.record({ x: coordinate, y: coordinate, z: zoom }), {
		nil: undefined,
	}),
});

/** The query as Next hands it to a page: one value, or a list when repeated. */
const queryOf = (search: string): Record<string, string | string[]> => {
	const params = new URLSearchParams(search);
	const query: Record<string, string | string[]> = {};
	for (const key of new Set(params.keys())) {
		const all = params.getAll(key);
		query[key] = all.length > 1 ? all : (all[0] ?? "");
	}
	return query;
};

/** An address the way a browser keeps it after a reload or a shared link. */
const throughBrowser = (path: string): URL =>
	new URL(path, "https://mc.example");

propTest(
	"map link: what the address says reads back as the same map",
	property(link, (state) => {
		const url = throughBrowser(`/?${writeLink(state as LinkState)}`);
		expect(readLink(queryOf(url.search))).toEqual(state as LinkState);
	})
);

const route = gen.oneOf(
	gen.constant({ view: "map" }),
	gen.constant({ view: "browse" }),
	gen.constant({ view: "versions" }),
	gen.record({ version: name, view: gen.constant("version") }),
	gen.record({
		kind: gen.constantFrom(...ENTITY_KINDS),
		view: gen.constant("kind"),
	}),
	gen.record({
		kind: gen.constantFrom(...ENTITY_KINDS),
		slug: name,
		view: gen.constant("record"),
	})
);

propTest(
	"panel path: every panel has one address that opens it again",
	property(route, (panel) => {
		const url = throughBrowser(panelPath(panel as PanelRoute));
		expect(readPanelPath(url.pathname)).toEqual(panel as PanelRoute);
	})
);
