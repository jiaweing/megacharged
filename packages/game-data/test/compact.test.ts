import { describe, expect, test } from "bun:test";

import type { EntityDetail, VersionDiff } from "../src/api";
import {
	type CompactSceneData,
	compactDiff,
	compactEntity,
	diffApiPath,
	expandEntity,
	recordApiPath,
} from "../src/compact";
import type { AreaData, MapMarker, Stat } from "../src/entity";

const level = (value: number): Stat[] => [
	{ label: "Level", source: "zones.Level", value },
	{ label: "Is ambush", source: "zones.IsAmbush", value: true },
];

const marker = (id: string, stats: Stat[]): MapMarker => ({
	id,
	label: "Scorcher",
	layer: "monster",
	ref: { key: "TID_WHELP", kind: "monster" },
	stats,
	x: 18.5,
	y: 20.5,
	zone: "portal_ambush",
});

const MARKERS = [
	marker("z0", level(1)),
	marker("z1", level(2)),
	marker("z2", level(1)),
	marker("p0", []),
];

const area = (map: AreaData["map"]): EntityDetail => ({
	data: { map, scene: "cave", sceneType: "OpenWorld", worldType: "Dragonling" },
	firstSeenVersion: "14.4.0",
	gameVersion: "14.4.0",
	key: "W01_OA3",
	kind: "area",
	lastSeenVersion: "14.4.0",
	linked: {},
	name: "Corrupted Cave",
	refs: [],
	releaseRule: "scene",
	slug: "corrupted-cave",
	stats: [],
});

const CAVE = area({
	height: 40,
	legend: {
		boss: "Boss",
		campaignBoss: "Campaign boss",
		chaosFog: "Chaos fog",
		event: "Event",
		friendly: "Friendly",
		monster: "Monster",
		poi: "Point of interest",
	},
	markers: MARKERS,
	tilePixels: 1,
	width: 40,
	zones: [],
});

/** A value as it comes out of an API answer. */
const sent = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe("the compact form of a record", () => {
	test("sends each list of marker stats once", () => {
		const { map } = sent(compactEntity(CAVE)).data as CompactSceneData;
		expect(map.statSheets).toEqual([level(1), level(2), []]);
		expect(map.markers.map(({ sheet }) => sheet)).toEqual([0, 1, 0, 2]);
		for (const item of map.markers) {
			expect(item).not.toHaveProperty("stats");
		}
	});

	test("loses nothing and leaves the record it was made from alone", () => {
		const before = sent(CAVE);
		const full = expandEntity(sent(compactEntity(CAVE)));
		expect(full).toEqual(before);
		expect((full.data as AreaData).map).not.toHaveProperty("statSheets");
		expect(CAVE).toEqual(before);
	});

	test("a full answer of an older API reads the same", () => {
		expect(expandEntity(sent(CAVE))).toEqual(sent(CAVE));
	});

	test("a record without a map stays as it is", () => {
		const plain = area(undefined);
		expect(compactEntity(plain)).toBe(plain);
		expect(expandEntity(plain)).toBe(plain);
	});
});

test("only places ask for the compact form", () => {
	expect(recordApiPath("area", "corrupted-cave")).toBe(
		"/entities/area/corrupted-cave?form=compact"
	);
	expect(recordApiPath("boss", "chaos-smasher")).toBe(
		"/entities/boss/chaos-smasher"
	);
	expect(diffApiPath("14.4.0")).toBe("/diff/14.4.0?form=compact");
});

test("a diff tells the map changes of a record as one", () => {
	const text = { after: "Cave", before: "Old Cave", path: "name" };
	const spot = { after: 2, before: 1, path: "data.map.markers[z0].x" };
	const near = { after: 2, before: 1, path: "data.mapped" };
	const change = { kind: "area", name: "Cave", slug: "cave" } as const;
	const diff: VersionDiff = {
		added: [{ ...change, key: "new" }],
		changed: [
			{
				...change,
				fields: [spot, text, { ...spot, path: "data.map.width" }, near],
				key: "moved",
				moreFields: 4,
			},
			{ ...change, fields: [text], key: "named" },
		],
		gameVersion: "14.4.0",
		linked: {},
		removed: [],
	};
	const compact = compactDiff(diff);
	expect(compact.changed[0]).toEqual({
		...change,
		fields: [text, near, { path: "data.map" }],
		key: "moved",
		moreFields: 4,
	});
	expect(compact.changed[1]).toBe(diff.changed[1]);
	expect({ ...compact, changed: diff.changed }).toEqual(diff);
});
