/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { SpawnArea } from "@mocodb/game-data/api";

import { timedPlaces } from "./record-spawn-times";

const area = (
	kind: SpawnArea["kind"],
	name: string,
	slug: string,
	spots?: number
): SpawnArea => ({
	kind,
	markerIds: [],
	markers: spots ?? 1,
	name,
	rules: spots
		? { ambush: 0, maxSeconds: 30, minSeconds: 30, spots }
		: undefined,
	slug,
	unplaced: 0,
});

const slugs = (list: readonly SpawnArea[], open?: string) =>
	timedPlaces(list, open).map((place) => place.area.slug);

describe("places with a spawn timer", () => {
	const list = [
		area("area", "Overgrown Ruins", "overgrown-ruins", 16),
		area("rift", "Dead End", "dead-end", 2),
		area("rift", "Dead End", "dead-end-2", 5),
		area("area", "Hall Of Idols", "hall-of-idols"),
		area("area", "Overgrown Ruins", "overgrown-ruins-campaign-1", 3),
	];

	test("places without a timer are left out, versions of a rift are one", () => {
		expect(slugs(list)).toEqual([
			"overgrown-ruins",
			"dead-end-2",
			"overgrown-ruins-campaign-1",
		]);
	});

	test("the open map comes first, also as the quieter version of a rift", () => {
		expect(slugs(list, "overgrown-ruins-campaign-1")[0]).toBe(
			"overgrown-ruins-campaign-1"
		);
		expect(slugs(list, "rift:dead-end")).toEqual([
			"dead-end",
			"overgrown-ruins",
			"overgrown-ruins-campaign-1",
		]);
	});
});
