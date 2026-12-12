import { describe, expect, test } from "bun:test";

import type { RiftData } from "@mocodb/game-data/entity";

import { EMPTY_DOJO_RULE } from "../src/import/areas";
import { buildImport } from "../src/import/build";
import type { DraftEntity } from "../src/import/entity-factory";
import { area, entry, rift, writeExtract } from "./import-fixtures";

/* Rifts and dojos told apart, and their battle details. A made-up game. */

const built = buildImport(
	writeExtract({
		english: {
			TID_ARENA: "Ring",
			TID_BASICS: "Basics",
			TID_CAGE: "Cage",
			TID_CRAB: "Crab Catcher",
			TID_GRUB: "Grub",
			TID_GRUB_KING: "Grub King",
			TID_LOOT: "Loot Bot",
			TID_LOOT_EVENT: "Reboot the bots",
			TID_LUNA: "Luna",
			TID_PIT: "Pit",
			TID_SOLO: "Solo Dojo 1",
		},
		maps: {
			w00_dg_dojo_cage: { zones: ["z_grub", "z_king", "z_grub"] },
			w00_ring: { zones: [] },
			w00_solo_dg01: { zones: ["z_king"] },
		},
		tables: {
			battle_scenes: [
				area("W01_FIELD", { TID: "TID_PIT" }),
				rift("W01_DG_PIT", {
					BossEnemyHealthIncreasePercent: 130,
					DungeonSet: 3,
					DungeonWinCondition: "KillAllMonsters",
					oneButtonDifficulty: 2,
					ParagonSeason: 2,
					PlayerCount: 3,
					RandomEvent1: "Grub",
					RandomEvent1Chance: 2500,
					RandomEvent2: "LootBot",
					RandomEvent2Chance: 500,
					RandomEvent3: "Luna",
					RandomEventLevel: 1,
					SmallEnemyDamageAndHealingIncreasePercent: -75,
					SmallEnemySpeedBoostPercent: 45,
					TID: "TID_PIT",
					TimeInSeconds: 120,
					VisibleOnlyInMatchingSeason: true,
				}),
				rift("W00_SOLO_DG01", {
					GameMode: "Defense",
					TID: "TID_BASICS",
					WorldType: "MocoGym",
				}),
				rift("W00_DG_DOJO_CAGE", {
					GearScore: 700,
					SceneType: "Arena",
					TID: "TID_CAGE",
					WorldType: "MocoGym",
					XpLevelReg: 1,
				}),
				rift("W00_DG_DOJO_SPIN0_1MINUTE_DIFFICULTY1", {
					oneButtonDifficulty: 1,
					TID: "TID_CRAB",
					WorldType: "Cat",
				}),
				rift("SOLO_DOJO_01_DIFFICULTY1", {
					TID: "TID_SOLO",
					WorldType: "Beetle",
				}),
				rift("W00_DOJOMASTER", { TID: "TID_PIT", WorldType: "Beetle" }),
				rift("W00_SOLO_DG02", {
					Disabled: true,
					TID: "TID_BASICS",
					WorldType: "MocoGym",
				}),
				rift("W00_RING", {
					SceneJSON: "scene/w00_ring.json",
					TID: "TID_ARENA",
					WorldType: "MocoGym",
				}),
				entry("PVP_RING", {
					SceneJSON: "scene/w00_pvp.json",
					SceneType: "PvpTeam",
					TID: "TID_ARENA",
					WorldType: "MocoGym",
				}),
			],
			characters: [
				entry("Grub", { CharacterType: "Normal", TID: "TID_GRUB" }),
				entry("GrubKing", { CharacterType: "Boss", TID: "TID_GRUB_KING" }),
				entry("LootBot", {
					CharacterType: "Strong",
					EventTID: "TID_LOOT_EVENT",
					TID: "TID_LOOT",
				}),
				entry("Luna", { CharacterType: "Soldier", TID: "TID_LUNA" }),
			],
			zones: [
				entry("z_grub", { NPC: "Grub" }),
				entry("z_king", { NPC: "GrubKing" }),
			],
		},
	})
).entities;

const find = (key: string): DraftEntity => {
	const entity = built.find((e) => e.key === key);
	if (!entity) {
		throw new Error(`no record ${key}`);
	}
	return entity;
};

const keysOf = (kind: string): string[] =>
	built
		.filter((e) => e.kind === kind)
		.map((e) => e.key)
		.sort();

describe("dojo rule", () => {
	test("MocoGym battle scenes and DOJO row names are dojos, the rest rifts", () => {
		expect(keysOf("dojo")).toEqual([
			"SOLO_DOJO_01_DIFFICULTY1",
			"W00_DG_DOJO_CAGE",
			"W00_DG_DOJO_SPIN0_1MINUTE_DIFFICULTY1",
			"W00_RING",
			"W00_SOLO_DG01",
			"W00_SOLO_DG02",
		]);
		expect(keysOf("rift")).toEqual(["W00_DOJOMASTER", "W01_DG_PIT"]);
		expect(keysOf("area")).toEqual(["W01_FIELD"]);
	});

	test("PvP scenes stay out even in the dojo world type", () => {
		expect(built.some((e) => e.key === "PVP_RING")).toBe(false);
	});

	test("the release gate is the same for dojos", () => {
		expect(find("W00_SOLO_DG01").released).toBe(true);
		expect(find("W00_SOLO_DG02").released).toBe(false);
		expect(find("W00_SOLO_DG02").releaseRule).toContain("Disabled");
	});

	test("a dojo with nothing to fight is hidden", () => {
		expect(find("W00_RING").released).toBe(false);
		expect(find("W00_RING").releaseRule).toBe(EMPTY_DOJO_RULE);
		expect(find("MocoGym").refs).not.toContainEqual({
			key: "W00_RING",
			kind: "dojo",
		});
	});

	test("a world lists its released dojos", () => {
		const world = find("MocoGym");
		expect(world.kind).toBe("world");
		expect(world.refs.map((ref) => `${ref.kind}:${ref.key}`)).toContain(
			"dojo:W00_SOLO_DG01"
		);
	});
});

describe("battle details", () => {
	const pit = find("W01_DG_PIT").data as RiftData;

	test("level, time, players, win condition, set and season come from their columns", () => {
		expect(pit).toMatchObject({
			dungeonSet: 3,
			dungeonWinCondition: "KillAllMonsters",
			oneButtonDifficulty: 2,
			paragonSeason: 2,
			playerCount: 3,
			randomEventLevel: 1,
			timeInSeconds: 120,
			visibleOnlyInMatchingSeason: true,
		});
		expect(find("W00_DG_DOJO_CAGE").data).toMatchObject({
			gearScore: 700,
			sceneType: "Arena",
			xpLevelReg: 1,
		});
		expect(find("W00_SOLO_DG01").data).toMatchObject({ gameMode: "Defense" });
	});

	test("empty cells leave the field out", () => {
		expect("gearScore" in pit).toBe(false);
		expect("oneButtonRarity" in pit).toBe(false);
		expect(pit.enemyModifiers).toEqual({
			boss: { healthIncreasePercent: 130 },
			large: {},
			small: { damageAndHealingIncreasePercent: -75, speedBoostPercent: 45 },
		});
	});

	test("random events keep their chance and name, and link a creature that has a record", () => {
		expect(pit.randomEvents).toEqual([
			{
				chance: 2500,
				character: "Grub",
				name: "Grub",
				ref: { key: "TID_GRUB", kind: "monster" },
			},
			{
				chance: 500,
				character: "LootBot",
				name: "Reboot the bots",
				ref: { key: "TID_LOOT_EVENT", kind: "event" },
			},
			// A slot without a chance is not proven to roll, so Luna gets no link.
			{ character: "Luna", name: "Luna" },
		]);
	});

	test("monsters and bosses come from the map's spawns, once each", () => {
		const cage = find("W00_DG_DOJO_CAGE").data as RiftData;
		expect(cage.monsters).toEqual([{ key: "TID_GRUB", kind: "monster" }]);
		expect(cage.bosses).toEqual([{ key: "TID_GRUB_KING", kind: "boss" }]);
		expect(pit.monsters).toEqual([]);
	});

	test("areas keep the plain area data", () => {
		expect("randomEvents" in find("W01_FIELD").data).toBe(false);
	});

	test("monsters spawned in a dojo point at the dojo, and a rift that rolls them as a random event points at the rift", () => {
		expect(find("TID_GRUB").refs).toEqual([
			{ key: "W01_DG_PIT", kind: "rift" },
			{ key: "W00_DG_DOJO_CAGE", kind: "dojo" },
		]);
	});
});
