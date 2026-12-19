import { describe, expect, test } from "bun:test";

import type {
	AreaData,
	CreatureData,
	MapMarker,
	SpawnSite,
} from "@mocodb/game-data/entity";

import { buildImport } from "../src/import/build";
import type { DraftEntity } from "../src/import/entity-factory";
import { zoneCreatures } from "../src/import/zone-creatures";
import { area, entry, writeExtract } from "./import-fixtures";

/*
 * Spawn zones with several zones.csv rows, one per creature (issue #32). A
 * made-up game in the shape of 14.4.0's Overgrown Ruins: its boss zone
 * W01_OA2_DragonlingBossEasyTop has a row for Juggler, then rows for Smasher
 * and Heavy Boomer that carry only NPC, Level, EliteChance and NPCWeight.
 * Chaos Smasher is a random event of the scene (RandomEvent4, chance 500).
 */

const boss = (name: string, tid: string) =>
	entry(name, { CharacterType: "Boss", TID: tid });

const data = writeExtract({
	english: {
		TID_CHAOS_SMASHER: "Chaos Smasher",
		TID_GRUB: "Grub",
		TID_HEAVY_BOOMER: "Heavy Boomer",
		TID_JUGGLER: "Juggler",
		TID_NEVER: "Never Rolled",
		TID_RUINS: "Overgrown Ruins",
		TID_SMASHER: "Smasher",
	},
	maps: {
		w01_oa2_ruins: {
			scripts: [
				{
					encounters: [
						{
							code: 7,
							nexus: [5, 5],
							spawners: [{ x: 6, y: 6, zone: "z_fog_bosses" }],
						},
					],
				},
			],
			zones: ["z_bosses", "z_grub"],
		},
	},
	tables: {
		battle_scenes: [
			area("W01_OA2_RUINS", {
				RandomEvent1: "NeverRolled",
				RandomEvent1Chance: 0,
				RandomEvent4: "ChaosSmasher",
				RandomEvent4Chance: 500,
				TID: "TID_RUINS",
			}),
		],
		characters: [
			boss("DragonlingBossEasyOpen", "TID_JUGGLER"),
			boss("DragonlingDungeonBossOpen", "TID_SMASHER"),
			boss("DragonlingRaidBoss1Open", "TID_HEAVY_BOOMER"),
			boss("ChaosSmasher", "TID_CHAOS_SMASHER"),
			boss("NeverRolled", "TID_NEVER"),
			entry("Grub", { CharacterType: "Normal", TID: "TID_GRUB" }),
		],
		zones: [
			{
				name: "z_bosses",
				rows: [
					{
						EliteChance: 50,
						Level: 1,
						Name: "z_bosses",
						NPC: "DragonlingBossEasyOpen",
						NPCSpawnFrequencySec: 30,
						NPCWeight: 1,
						PatrolChance: 1000,
					},
					{
						EliteChance: 50,
						Level: 1,
						Name: "",
						NPC: "DragonlingDungeonBossOpen",
						NPCWeight: 1,
					},
					{
						Level: 1,
						Name: "",
						NPC: "DragonlingRaidBoss1Open",
						NPCWeight: 1,
					},
				],
			},
			{
				name: "z_fog_bosses",
				rows: [
					{ Name: "z_fog_bosses", NPC: "DragonlingBossEasyOpen" },
					{ Name: "", NPC: "Grub" },
					{ Name: "", NPC: "DragonlingDungeonBossOpen" },
				],
			},
			entry("z_grub", { NPC: "Grub", NPCSpawnFrequencySec: 10 }),
		],
	},
});

const built = buildImport(data).entities;

const record = (kind: string, name: string): DraftEntity => {
	const found = built.find((e) => e.kind === kind && e.name === name);
	if (!found) {
		throw new Error(`no ${kind} ${name}`);
	}
	return found;
};

const spawnsOf = (kind: string, name: string): SpawnSite[] => {
	const { spawns } = record(kind, name).data as CreatureData;
	return spawns;
};

const ruins = record("area", "Overgrown Ruins");
const markers = (ruins.data as AreaData).map?.markers ?? [];
const marker = (id: string): MapMarker => {
	const found = markers.find((m) => m.id === id);
	if (!found) {
		throw new Error(`no marker ${id}`);
	}
	return found;
};
const statOf = (m: MapMarker, source: string) =>
	m.stats.find((stat) => stat.source === source)?.value;

describe("zoneCreatures", () => {
	test("reads every row of a zone, later rows sharing the first row's zone columns", () => {
		const creatures = zoneCreatures(data, "z_bosses");
		expect(creatures.map((c) => c.character)).toEqual([
			"DragonlingBossEasyOpen",
			"DragonlingDungeonBossOpen",
			"DragonlingRaidBoss1Open",
		]);
		const [, smasher, boomer] = creatures;
		expect(smasher?.row.NPCSpawnFrequencySec).toBe(30);
		expect(smasher?.row.PatrolChance).toBe(1000);
		expect(smasher?.row.EliteChance).toBe(50);
		// A creature column the row leaves empty is not taken from the first row.
		expect(boomer?.row.EliteChance).toBeUndefined();
		expect(boomer?.row.NPC).toBe("DragonlingRaidBoss1Open");
	});

	test("a zone that is not in the table has no creatures", () => {
		expect(zoneCreatures(data, "z_missing")).toEqual([]);
		expect(zoneCreatures(data, undefined)).toEqual([]);
	});
});

describe("a spawn zone of several creatures", () => {
	test("gets a marker per creature on one spot, the first keeping the zone's id", () => {
		const ids = ["z0", "z0-2", "z0-3"];
		expect(ids.map((id) => marker(id).label)).toEqual([
			"Juggler",
			"Smasher",
			"Heavy Boomer",
		]);
		for (const id of ids) {
			expect(marker(id).spot).toBe("z0");
			expect(marker(id).zone).toBe("z_bosses");
			expect([marker(id).x, marker(id).y]).toEqual([
				marker("z0").x,
				marker("z0").y,
			]);
		}
	});

	test("each marker has its own row's stats and names the others", () => {
		const smasher = marker("z0-2");
		expect(statOf(smasher, "zones.NPCSpawnFrequencySec")).toBe(30);
		expect(statOf(smasher, "zones.EliteChance")).toBe(50);
		expect(statOf(smasher, "zones.NPCWeight")).toBe(1);
		expect(statOf(smasher, "map shared spot")).toBe("Juggler, Heavy Boomer");
		expect(statOf(marker("z0-3"), "zones.EliteChance")).toBeUndefined();
	});

	test("a zone of one creature keeps a plain marker", () => {
		const grub = marker("z1");
		expect(grub.label).toBe("Grub");
		expect(grub.spot).toBeUndefined();
		expect(statOf(grub, "zones.NPCWeight")).toBeUndefined();
		expect(statOf(grub, "map shared spot")).toBeUndefined();
	});

	test("every creature of the zone lists the area on its page", () => {
		for (const name of ["Juggler", "Smasher", "Heavy Boomer"]) {
			expect(
				spawnsOf("boss", name).some(
					(site) => site.area.key === ruins.key && site.zone === "z_bosses"
				)
			).toBe(true);
		}
	});
});

describe("a Chaos Fog spawner of several creatures", () => {
	test("pins each boss on one spot and leaves the monster to the creature pages", () => {
		const juggler = marker("e7b0");
		const smasher = marker("e7b0-2");
		expect([juggler.label, smasher.label]).toEqual(["Juggler", "Smasher"]);
		expect(juggler.spot).toBe("e7b0");
		expect(smasher.spot).toBe("e7b0");
		expect([smasher.x, smasher.y]).toEqual([6.5, 6.5]);
		expect(statOf(smasher, "map shared spot")).toBe("Juggler");
		expect(markers.filter((m) => m.id.startsWith("e7b0"))).toHaveLength(2);
		expect(
			spawnsOf("monster", "Grub").some(
				(site) => site.encounter && site.zone === "z_fog_bosses"
			)
		).toBe(true);
	});
});

describe("random map events", () => {
	test("are listed with the map without a pin, only when they can roll", () => {
		const events = markers.filter((m) => m.randomEvent);
		expect(events.map((m) => [m.id, m.label, m.unplaced])).toEqual([
			["r1", "Chaos Smasher", true],
		]);
		// "e" ids are the Chaos Fog's: quest steps look them up by code.
		expect(marker("e7").layer).toBe("chaosFog");
	});
});
