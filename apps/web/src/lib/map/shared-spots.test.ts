/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { MapMarker } from "@mocodb/game-data/entity";

import { legendRows } from "./legend";
import { categorySigns } from "./marker-types";
import type { Glyph } from "./model";
import { buildStage } from "./stage-build";

/*
 * A spawn zone that can spawn several creatures (issue #32): Overgrown Ruins'
 * boss zones hold Juggler, Smasher and Heavy Boomer on one spot, so the import
 * writes a marker for each with the same `spot`. Chaos Smasher is a random
 * event of the map, listed without a pin. Made-up markers in that shape.
 */

const boss = (
	id: string,
	key: string,
	label: string,
	extra: Partial<MapMarker> = {}
): MapMarker => ({
	id,
	label,
	layer: "boss",
	ref: { key, kind: "boss" },
	stats: [],
	x: 10.5,
	y: 4.5,
	...extra,
});

const shared = (others: string) => ({
	stats: [
		{ label: "Spawns every", source: "zones.NPCSpawnFrequencySec", value: 30 },
		{ label: "Weight", source: "zones.NPCWeight", value: 1 },
		{
			label: "Shares this spot with",
			source: "map shared spot",
			value: others,
		},
	],
});

const markers: MapMarker[] = [
	boss("z0", "JUGGLER", "Juggler", {
		spot: "z0",
		...shared("Smasher, Heavy Boomer"),
	}),
	boss("z0-2", "SMASHER", "Smasher", {
		spot: "z0",
		...shared("Juggler, Heavy Boomer"),
	}),
	boss("z0-3", "BOOMER", "Heavy Boomer", {
		spot: "z0",
		...shared("Juggler, Smasher"),
	}),
	boss("z1", "JUGGLER", "Juggler", { x: 20.5 }),
	boss("r1", "CHAOS_SMASHER", "Chaos Smasher", {
		randomEvent: true,
		unplaced: true,
		x: 0,
		y: 0,
	}),
	boss("z2", "SWATCH", "Swatch Boss", { unplaced: true }),
];

const SIGNS = new Map<string, Glyph>();
const built = buildStage({ markers, zones: [] }, {}, SIGNS, () => undefined);

describe("a spot that can spawn several creatures", () => {
	test("has a pin per creature, all on the spot", () => {
		const pins = built.markers.filter((m) => m.id.startsWith("z0"));
		expect(pins.map((m) => m.label)).toEqual([
			"Juggler",
			"Smasher",
			"Heavy Boomer",
		]);
		expect(new Set(pins.map((m) => `${m.x},${m.y}`)).size).toBe(1);
	});

	test("counts once in the legend, while each creature keeps its own count", () => {
		const [pin] = built.markers;
		const cat = pin?.cat;
		expect(cat).toBeDefined();
		if (!cat) {
			return;
		}
		expect(built.shared[cat]).toBe(2);
		const rows = legendRows({
			glyphs: categorySigns(SIGNS),
			groups: built.groups,
			shared: built.shared,
		});
		// Four pins on two spots.
		expect(rows.find((row) => row.cat === cat)?.count).toBe(2);
		const counts = Object.fromEntries(
			built.groups.map((group) => [group.name, group.count])
		);
		expect(counts).toEqual({ "Heavy Boomer": 1, Juggler: 2, Smasher: 1 });
	});

	test("its card names the others and keeps the weight out", () => {
		const smasher = built.markers.find((m) => m.id === "z0-2");
		const facts = smasher ? built.facts[smasher.f] : undefined;
		expect(facts?.map((fact) => fact.label)).toEqual([
			"Spawns every",
			"Shares this spot with",
		]);
		const others = facts?.find(
			(fact) => fact.label === "Shares this spot with"
		);
		expect(others?.value).toBe("Juggler, Heavy Boomer");
	});
});

describe("things without a spot", () => {
	test("a random event is listed as random, a key swatch is not", () => {
		const unplaced = Object.fromEntries(
			built.unplaced.map((group) => [group.name, group.random ?? false])
		);
		expect(unplaced).toEqual({ "Chaos Smasher": true, "Swatch Boss": false });
		expect(built.markers.some((m) => m.id === "r1")).toBe(false);
	});
});
