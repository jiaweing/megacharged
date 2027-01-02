import { describe, expect, test } from "bun:test";

import type { MapMarker } from "../src/entity";
import { spawnEvery, spawnRules } from "../src/spawn-rules";

const marker = (
	seconds?: number,
	more: Partial<MapMarker> = {},
	ambush = false
): MapMarker => ({
	id: "z0",
	label: "Heavy Boomer",
	layer: "campaignBoss",
	stats: [
		...(seconds === undefined
			? []
			: [
					{
						label: "Spawns every",
						source: "zones.NPCSpawnFrequencySec",
						value: seconds,
					},
				]),
		...(ambush
			? [{ label: "Ambush", source: "zones.IsAmbush", value: true }]
			: []),
	],
	x: 1,
	y: 1,
	...more,
});

describe("spawn rules", () => {
	test("Heavy Boomer in Overgrown Ruins: 3 spots on a timer, its 3 story spots left out", () => {
		const rules = spawnRules([
			marker(30),
			marker(30),
			marker(30),
			marker(9999),
			marker(9999),
			marker(999),
		]);
		expect(rules).toEqual({
			ambush: 0,
			maxSeconds: 30,
			minSeconds: 30,
			spots: 3,
		});
		expect(rules && spawnEvery(rules)).toBe("Every 30 s");
	});

	test("spots with different timers give both ends, ambushes are counted", () => {
		const rules = spawnRules([marker(5), marker(2, {}, true), marker(5)]);
		expect(rules).toEqual({
			ambush: 1,
			maxSeconds: 5,
			minSeconds: 2,
			spots: 3,
		});
		expect(rules && spawnEvery(rules)).toBe("Every 2 to 5 s");
	});

	test("no timer, no real spot or no marker at all: no rules", () => {
		expect(spawnRules([])).toBeUndefined();
		expect(spawnRules([marker(), marker(0), marker(9999)])).toBeUndefined();
		expect(spawnRules([marker(30, { unplaced: true })])).toBeUndefined();
	});

	test("a boss of a Chaos Fog comes with its fight, so its timer does not count", () => {
		const boss = marker(30);
		boss.stats.push({
			label: "Chaos Fog encounter",
			source: "map script.encounters.code",
			value: 3,
		});
		expect(spawnRules([boss])).toBeUndefined();
	});
});
