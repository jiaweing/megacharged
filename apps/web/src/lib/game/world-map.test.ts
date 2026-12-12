/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { EntityDetail } from "@mocodb/game-data/api";
import type {
	AreaData,
	MapMarker,
	MarkerLayer,
	ResolvedRef,
} from "@mocodb/game-data/entity";

import { entityLinks, resolveRefs } from "./links";
import {
	placeCounts,
	summariseWorld,
	visitHref,
	worldPlaces,
} from "./world-map";

/* Made-up entities, shaped like the game API's answers. */

const ref = (kind: ResolvedRef["kind"], key: string, name = key) => ({
	key,
	kind,
	name,
	slug: key.toLowerCase(),
});

const LEGEND: Record<MarkerLayer, string> = {
	boss: "Boss",
	campaignBoss: "Campaign boss",
	chaosFog: "Chaos",
	event: "Event",
	friendly: "Friendly",
	monster: "Monster",
	poi: "Landmark",
};

function detail(
	partial: Partial<EntityDetail> & Pick<EntityDetail, "kind" | "key" | "name">
): EntityDetail {
	return {
		data: { areas: [] },
		firstSeenVersion: "1.0.0",
		gameVersion: "1.0.0",
		lastSeenVersion: "1.0.0",
		linked: {},
		refs: [],
		releaseRule: "fixture",
		slug: partial.key.toLowerCase(),
		stats: [],
		...partial,
	};
}

let markerSeq = 0;
const marker = (
	layer: MarkerLayer,
	target?: { kind: ResolvedRef["kind"]; key: string }
): MapMarker => {
	markerSeq += 1;
	return {
		id: `m${markerSeq}`,
		label: target?.key ?? layer,
		layer,
		ref: target ? { key: target.key, kind: target.kind } : undefined,
		stats: [],
		x: 1,
		y: 1,
	};
};

function area(
	key: string,
	name: string,
	markers: MapMarker[],
	linked: ResolvedRef[]
) {
	const data: AreaData = {
		map: { height: 10, legend: LEGEND, markers, tilePixels: 4, width: 10 },
		scene: key,
		sceneType: "OpenArea",
	};
	return detail({
		data,
		key,
		kind: "area",
		linked: Object.fromEntries(linked.map((r) => [`${r.kind}:${r.key}`, r])),
		mapImageUrl: `/api/maps/area/${key.toLowerCase()}.png`,
		name,
	});
}

const VISIT_HREF = /^\/db\/areas\/forest\?marker=m\d+$/;

const OGRE = ref("boss", "OGRE", "Ogre");
const OGRE_TWIN = { ...ref("boss", "OGRE_HARD", "Ogre") };
const BUG = ref("monster", "BUG", "Bug");
const HIDDEN_BOSS = { key: "SECRET", kind: "boss" as const };

describe("worldPlaces", () => {
	test("keeps released areas, rifts and dojos in order, drops unreleased and repeats", () => {
		const forest = ref("area", "FOREST", "Forest");
		const cave = ref("rift", "CAVE", "Cave");
		const gym = ref("dojo", "GYM", "Gym");
		const world = detail({
			data: {
				areas: [
					{ key: "FOREST", kind: "area" },
					{ key: "HIDDEN", kind: "area" },
					{ key: "CAVE", kind: "rift" },
					{ key: "GYM", kind: "dojo" },
					{ key: "FOREST", kind: "area" },
				],
			},
			key: "W1",
			kind: "world",
			linked: { "area:FOREST": forest, "dojo:GYM": gym, "rift:CAVE": cave },
			name: "World",
		});
		const places = worldPlaces(world);
		expect(places.areas.map((p) => p.slug)).toEqual(["forest"]);
		expect(places.rifts.map((p) => p.slug)).toEqual(["cave"]);
		expect(places.dojos.map((p) => p.slug)).toEqual(["gym"]);
		expect(placeCounts(places)).toBe("1 area, 1 rift and 1 dojo");
	});

	test("placeCounts leaves out the kinds a world does not have", () => {
		const gym = ref("dojo", "GYM", "Gym");
		const hall = ref("dojo", "HALL", "Hall");
		expect(placeCounts({ areas: [], dojos: [gym, hall], rifts: [] })).toBe(
			"2 dojos"
		);
		expect(placeCounts({ areas: [gym], dojos: [], rifts: [hall, gym] })).toBe(
			"1 area and 2 rifts"
		);
		expect(placeCounts({ areas: [], dojos: [], rifts: [] })).toBe(
			"No released places yet"
		);
	});

	test("resolveRefs and entityLinks use refs and linked together", () => {
		const links = entityLinks({
			linked: { "area:A": ref("area", "A") },
			refs: [ref("boss", "B")],
		});
		expect(Object.keys(links).sort()).toEqual(["area:A", "boss:B"]);
		expect(
			resolveRefs(
				[
					{ key: "B", kind: "boss" },
					{ key: "X", kind: "boss" },
				],
				links
			).map((l) => l.slug)
		).toEqual(["b"]);
	});
});

describe("summariseWorld", () => {
	const forestLink = { kind: "area" as const, name: "Forest", slug: "forest" };
	const forestTwinLink = {
		kind: "area" as const,
		name: "Forest",
		slug: "forest-hard",
	};
	const swampLink = { kind: "area" as const, name: "Swamp", slug: "swamp" };
	const forest = area(
		"FOREST",
		"Forest",
		[
			marker("boss", OGRE),
			marker("boss", OGRE),
			marker("monster", BUG),
			marker("boss", HIDDEN_BOSS),
			marker("poi"),
		],
		[OGRE, BUG]
	);
	const forestHard = area(
		"FOREST_HARD",
		"Forest",
		[marker("boss", OGRE_TWIN), marker("monster", BUG)],
		[OGRE_TWIN, BUG]
	);

	const summary = summariseWorld([
		{ detail: forest, link: forestLink },
		{ detail: forestHard, link: forestTwinLink },
		{ detail: undefined, link: swampLink },
	]);

	test("counts markers per area and in total, unloaded areas count zero", () => {
		expect(summary.areas.map((a) => a.counts.boss)).toEqual([3, 1, 0]);
		expect(summary.totals.boss).toBe(4);
		expect(summary.totals.monster).toBe(2);
		expect(summary.totals.poi).toBe(1);
		expect(summary.areas[2]?.mapImageUrl).toBeUndefined();
		expect(summary.legend).toEqual(LEGEND);
	});

	test("lists released bosses per area, most markers first, never an unreleased one", () => {
		expect(summary.areas[0]?.bosses.map((b) => b.slug)).toEqual(["ogre"]);
		const all = JSON.stringify(summary);
		expect(all).not.toContain("SECRET");
		expect(all).not.toContain("secret");
	});

	test("gathers every boss and monster with the areas it spawns in", () => {
		const [top] = summary.residents.boss;
		expect(top?.link.slug).toBe("ogre");
		expect(top?.total).toBe(2);
		expect(top?.visits).toHaveLength(1);
		expect(top?.visits[0]?.count).toBe(2);
		const [bug] = summary.residents.monster;
		expect(bug?.total).toBe(2);
		expect(bug?.visits.map((v) => v.place.slug)).toEqual([
			"forest",
			"forest-hard",
		]);
	});

	test("tells apart areas and residents that share a name", () => {
		expect(summary.areas.map((a) => a.hint)).toEqual([
			"forest",
			"forest-hard",
			undefined,
		]);
		expect(summary.residents.boss.map((r) => r.hint)).toEqual([
			"ogre",
			"ogre_hard",
		]);
		expect(summary.residents.monster[0]?.visits.map((v) => v.hint)).toEqual([
			"forest",
			"forest-hard",
		]);
	});

	test("uses the variants of the game data where an area has one", () => {
		const copy = {
			...area("C01_FOREST", "Forest", [], []),
			variant: "Campaign 1",
		};
		const withCopy = summariseWorld([
			{ detail: forest, link: forestLink },
			{ detail: copy, link: ref("area", "C01_FOREST", "Forest") },
		]);
		expect(withCopy.areas.map((a) => a.hint)).toEqual([
			undefined,
			"Campaign 1",
		]);
	});

	test("links a visit to the area map with its marker selected", () => {
		const visit = summary.residents.boss[0]?.visits[0];
		expect(visit && visitHref(visit)).toMatch(VISIT_HREF);
	});
});
