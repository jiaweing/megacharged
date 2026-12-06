/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { EntityDetail } from "@mocodb/game-data/api";

import {
	creatureOf,
	groupSpawns,
	mapTarget,
	mergePlaces,
	placeTag,
	type SpawnGroup,
	toLinks,
} from "./entry-links";

/*
 * Entries as the API really sends them. On 5 Dec 2026 every event page
 * answered with a server error: an event has spawns but no variants, and the
 * page read the variants as a list.
 */

const entry = (fields: object): EntityDetail =>
	({
		firstSeenVersion: "14.4.0",
		gameVersion: "14.4.0",
		key: "TID_RUNNING_CAT",
		kind: "event",
		name: "ne.co",
		slug: "neco",
		...fields,
	}) as unknown as EntityDetail;

// The live answer for /api/entities/event/neco on that day, shortened.
const EVENT = entry({
	data: {
		character: "RunningCat",
		spawns: [
			{
				area: { key: "W01_SH_SQUARE", kind: "rift" },
				encounter: false,
				placements: 13,
				zone: "W01_OA05_Score_Cat",
			},
		],
	},
	linked: {
		"rift:W01_SH_SQUARE": {
			key: "W01_SH_SQUARE",
			kind: "rift",
			name: "Ceremonial Square",
			slug: "ceremonial-square",
		},
	},
	refs: [],
	stats: [],
});

describe("creatureOf", () => {
	test("an event without variants gets an empty list, and keeps its spawns", () => {
		const data = creatureOf(EVENT);
		expect(data.variants).toEqual([]);
		expect(data.spawns).toHaveLength(1);
	});

	test("an entry with no data at all gets two empty lists", () => {
		expect(creatureOf(entry({}))).toEqual({ spawns: [], variants: [] });
		expect(creatureOf(entry({ data: {} }))).toEqual({
			spawns: [],
			variants: [],
		});
	});

	test("a variant without stats gets an empty stat list", () => {
		const data = creatureOf(
			entry({
				data: { variants: [{ character: "Cat", characterType: "Boss" }] },
			})
		);
		expect(data.variants[0]?.stats).toEqual([]);
	});
});

describe("an entry with missing lists", () => {
	test("toLinks takes an entry without linked or refs", () => {
		expect(toLinks(entry({}))).toEqual({});
	});

	test("the event still finds its place on the map", () => {
		const links = toLinks(EVENT);
		const [group] = groupSpawns(creatureOf(EVENT).spawns, links);
		expect(group?.link.slug).toBe("ceremonial-square");
		expect(mapTarget(EVENT, links)?.query).toEqual({
			a: "rift:ceremonial-square",
			f: "event:TID_RUNNING_CAT",
		});
	});

	test("an event with no spawns has no map button and does not throw", () => {
		expect(mapTarget(entry({ data: {} }), {})).toBeUndefined();
	});
});

describe("a creature's place list", () => {
	const group = (
		key: string,
		kind: "area" | "rift",
		name: string,
		total: number
	): SpawnGroup => ({
		link: { kind, name, slug: key.toLowerCase() },
		ref: { key, kind },
		sites: [],
		total,
	});
	const deadEnd = [1, 2, 3, 4, 5].map((n) =>
		group(`RIFT_DEAD_END_${n}`, "rift", "Dead End", 50 - n)
	);
	const groups = [
		group("W01_OA02", "area", "Shrine Village", 60),
		...deadEnd,
		group("RIFT_ROOFTOP", "rift", "Rooftop Rumble - 1 Minute", 10),
	];

	test("rifts that share a name show once, by their busiest version", () => {
		const places = mergePlaces(groups);
		expect(places.map((p) => p.group.link.name)).toEqual([
			"Shrine Village",
			"Dead End",
			"Rooftop Rumble - 1 Minute",
		]);
		expect(places[1]?.group).toBe(deadEnd[0]);
		expect(places[1]?.versions).toHaveLength(5);
	});

	test("the picked version opens from its chip", () => {
		const places = mergePlaces(groups, deadEnd[3]);
		expect(places[1]?.group).toBe(deadEnd[3]);
	});

	test("areas that share a name stay apart", () => {
		const twins = [
			group("A1", "area", "Cave", 3),
			group("A2", "area", "Cave", 2),
		];
		expect(mergePlaces(twins)).toHaveLength(2);
	});
});

describe("a place's tag", () => {
	test("rifts and campaign copies of an area are marked", () => {
		expect(placeTag({ kind: "rift", name: "Dead End", slug: "dead-end" })).toBe(
			"Rift"
		);
		expect(
			placeTag({
				kind: "area",
				name: "Overgrown Ruins",
				slug: "overgrown-ruins-campaign-1",
			})
		).toBe("Campaign");
		expect(
			placeTag({
				kind: "area",
				name: "Overgrown Ruins",
				slug: "overgrown-ruins",
			})
		).toBeUndefined();
	});
});
