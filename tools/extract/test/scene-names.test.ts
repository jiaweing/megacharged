import { describe, expect, test } from "bun:test";

import type { RiftData } from "@mocodb/game-data/entity";

import { buildImport } from "../src/import/build";
import type { DraftEntity } from "../src/import/entity-factory";
import { BATTLE_KITS } from "../src/import/kits";
import { mapName } from "../src/import/scene-names";
import { kitName } from "../src/import/targets";
import { entry, rift, writeExtract } from "./import-fixtures";
import { at, masteryEvent } from "./mastery-fixtures";

/*
 * The game's own names for scenes whose TID is not a name
 * (src/import/scene-names.ts), and the release gate of the weapon a dojo's
 * time goals name (kitName in src/import/targets.ts). A made-up game: a
 * scavenger rift named by its objective line, two dojos of a released kit
 * (one under its working name) and one dojo of a kit whose attack is not for
 * players.
 */

const english = {
	TID_COLLECT: "Collect resources from the scavengers that carry them!",
	TID_HAMMER: "HEAD BANGER",
	TID_HAMMER_DOJO0: "HAMMER DOJO 0",
	TID_SHIELD: "LAVA SHIELD",
	TID_SHIELD_DOJO0: "SHIELD DOJO 0",
	TID_SPIN: "Spin Ring",
	TID_W01_LOST_TEMPLE: "JUNGLE LOST TEMPLE",
	TID_W02_GHOST: "GHOST TOWN",
};

const gym = (name: string, tid: string) =>
	rift(name, { TID: tid, TimeInSeconds: 120, WorldType: "MocoGym" });

const tables = {
	achievements: [
		entry("MasteryHammerDojo1_2", {
			BattleKitCondition: "Hammer",
			TargetTime: 60,
		}),
		entry("MasteryShieldDojo1_2", {
			BattleKitCondition: "Shield",
			TargetTime: 50,
		}),
	],
	battle_kits: [
		entry("Hammer", {
			TID: "TID_HAMMER",
			Weapon: "HammerWeapon",
			WeaponsmithLevel: 2,
		}),
		at(
			1,
			entry("Shield", {
				TID: "TID_SHIELD",
				Weapon: "ShieldWeapon",
				WeaponsmithLevel: 3,
			})
		),
	],
	battle_scenes: [
		rift("OBD_SCAVENGER_1", {
			GameMode: "ScavengerHunt",
			SceneJSON: "scene/w01_lost_temple_collect.json",
			ScoreTreshold1: 500,
			TID: "TID_COLLECT",
		}),
		at(1, gym("W00_DG_DOJO_HAMMER0", "TID_HAMMER_DOJO0")),
		at(2, gym("W00_DG_DOJO_HAMMER1", "TID_SPIN")),
		at(3, gym("W00_DG_DOJO_SHIELD0", "TID_SHIELD_DOJO0")),
	],
	gear: [
		entry("HammerWeapon", { ForPlayer: true, Type: "Weapon" }),
		entry("ShieldWeapon", { Type: "Weapon" }),
	],
	objectives: [entry("COLLECT_X_OF_Y_1", { InfoTID: "TID_COLLECT" })],
};

const data = writeExtract({
	english,
	events: {
		"1472_MASTERY___WEAPON_DOJO___S1___LAVA_SHIELD": masteryEvent(
			"6700001",
			["10900003"],
			["BASIC"]
		),
		"1474_MASTERY___WEAPON_DOJO___S1___HEAD_BANGER": masteryEvent(
			"6700000",
			["10900001", "10900002"],
			["BASIC", "INTERMEDIATE"]
		),
	},
	maps: { w01_lost_temple: {} },
	tables,
});
const { entities } = buildImport(data);

const byKey = (key: string): DraftEntity => {
	const found = entities.find((entity) => entity.key === key);
	if (!found) {
		throw new Error(`no record ${key}`);
	}
	return found;
};

describe("scene names", () => {
	test("a rift whose TID is an objective line takes the name of the map its map extends", () => {
		expect(byKey("OBD_SCAVENGER_1").name).toBe("Jungle Lost Temple");
	});

	test("a map name comes from TID_<map>, and only from a map the data has", () => {
		expect(mapName(data, "w01_lost_temple_collect")).toBe("JUNGLE LOST TEMPLE");
		expect(mapName(data, "w01_lost_temple")).toBe("JUNGLE LOST TEMPLE");
		/* TID_W02_GHOST exists, but no map w02_ghost does. */
		expect(mapName(data, "w02_ghost_collect")).toBeUndefined();
		expect(mapName(data, undefined)).toBeUndefined();
	});

	test("a mastery dojo under its working name takes the weapon and the event's dungeon name", () => {
		expect(byKey("W00_DG_DOJO_HAMMER0").name).toBe("Head Banger Basic");
	});

	test("a mastery dojo with a name of its own keeps it", () => {
		expect(byKey("W00_DG_DOJO_HAMMER1").name).toBe("Spin Ring");
	});

	test("a dojo of a kit that may not be named keeps its working name", () => {
		expect(byKey("W00_DG_DOJO_SHIELD0").name).toBe("Shield Dojo 0");
	});
});

describe("weapon release gate of time goals", () => {
	test("a released kit names the weapon on its dojo's goals", () => {
		expect((byKey("W00_DG_DOJO_HAMMER0").data as RiftData).targets).toEqual([
			{
				goal: 1,
				measure: "time",
				source: "achievements.TargetTime",
				value: 60,
				weapon: "Head Banger",
			},
		]);
	});

	test("a kit whose attack is not for players keeps the goal and drops the weapon name", () => {
		expect((byKey("W00_DG_DOJO_SHIELD0").data as RiftData).targets).toEqual([
			{
				goal: 1,
				measure: "time",
				source: "achievements.TargetTime",
				value: 50,
			},
		]);
	});

	test("disabled, test, prototype or locked kits and kits without an attack row give no name", () => {
		const unlocked = { WeaponsmithLevel: 2 };
		const kits = writeExtract({
			english: { ...english, TID_FISH: "FISHERMAN" },
			tables: {
				battle_kits: [
					entry("Hammer", {
						TID: "TID_HAMMER",
						Weapon: "HammerWeapon",
						...unlocked,
					}),
					entry("Disabled", {
						Disabled: true,
						TID: "TID_HAMMER",
						Weapon: "HammerWeapon",
						...unlocked,
					}),
					entry("TempKit_Fisherman", {
						TID: "TID_FISH",
						Weapon: "HammerWeapon",
						...unlocked,
					}),
					entry("NoAttack", {
						TID: "TID_HAMMER",
						Weapon: "Missing",
						...unlocked,
					}),
					entry("Unnamed", { Weapon: "HammerWeapon", ...unlocked }),
					entry("OffAttack", {
						TID: "TID_HAMMER",
						Weapon: "OffWeapon",
						...unlocked,
					}),
					/* No Weaponsmith level and no battle_kit_levels rows: players cannot unlock it. */
					entry("Locked", { TID: "TID_HAMMER", Weapon: "HammerWeapon" }),
				],
				gear: [
					entry("HammerWeapon", { ForPlayer: true, Type: "Weapon" }),
					entry("OffWeapon", {
						Disabled: true,
						ForPlayer: true,
						Type: "Weapon",
					}),
				],
			},
		});
		const names = kits
			.table(BATTLE_KITS)
			.entries.map((kit) => [kit.name, kitName(kits, kit)]);
		expect(Object.fromEntries(names)).toEqual({
			Disabled: undefined,
			Hammer: "Head Banger",
			Locked: undefined,
			NoAttack: undefined,
			OffAttack: undefined,
			TempKit_Fisherman: undefined,
			Unnamed: undefined,
		});
	});
});
