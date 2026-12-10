/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import type { StageMarker } from "./model";
import { seedMarkers, stageSig } from "./seed-markers";

const marker = (id: string, g: string): StageMarker => ({
	cat: "monster",
	f: 0,
	g,
	id,
	label: id,
	x: 1,
	y: 1,
});

const markers = [
	marker("a", "monster:drog"),
	marker("b", "monster:drog"),
	marker("c", "boss:bone-smasher"),
	marker("d", "chest:small"),
];

describe("seedMarkers", () => {
	test("keeps nothing when the address picks and focuses nothing", () => {
		expect(seedMarkers({ markers }, {})).toEqual([]);
	});

	test("keeps every marker of the focused group", () => {
		expect(
			seedMarkers({ markers }, { focus: "monster:drog" }).map((m) => m.id)
		).toEqual(["a", "b"]);
	});

	test("keeps the picked marker and the focused group together", () => {
		expect(
			seedMarkers({ markers }, { focus: "boss:bone-smasher", marker: "d" }).map(
				(m) => m.id
			)
		).toEqual(["c", "d"]);
	});

	test("keeps nothing for a marker that is not on the map", () => {
		expect(seedMarkers({ markers }, { marker: "zz" })).toEqual([]);
	});
});

describe("stageSig", () => {
	const stage = { facts: [[]], groups: [], markers, zones: [] };

	test("changes with the marker count", () => {
		expect(stageSig(stage)).not.toBe(
			stageSig({ ...stage, markers: markers.slice(1) })
		);
	});

	test("changes with the fact sheets the markers point into", () => {
		expect(stageSig(stage)).not.toBe(stageSig({ ...stage, facts: [] }));
	});

	test("is the same for the same stage", () => {
		expect(stageSig(stage)).toBe(stageSig({ ...stage }));
	});
});
