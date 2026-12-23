import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { COSMETICS_TABLE } from "../src/cosmetics";
import { buildImport } from "../src/import/build";
import { kitWeapons } from "../src/import/kit-weapons";
import { entry, rift, writeExtract } from "./import-fixtures";

/*
 * The weapon list is one weapon per battle kit players can unlock
 * (src/import/kit-weapons.ts). A made-up game with the three cases 14.4.0
 * has: a kit whose older gear row has another name (Storm Weaver, once
 * Spinsickle), a kit without an older row (Pyro), and a skin with a gear row
 * of its own in the old progression (Bedrock Lava Shield). Buzz-Kill is a kit
 * nobody can unlock yet.
 */

const older = (name: string, prefab: string, tid: string) =>
	entry(name, {
		EstimatedXpLevel: 5,
		ForPlayer: true,
		GraphicsAsset: prefab,
		TID: tid,
		Type: "Weapon",
	});

const attack = (name: string, prefab: string) =>
	entry(name, { ForPlayer: true, GraphicsAsset: prefab, Type: "Weapon" });

const SKIN_ROW = "w0004_lavashield_weapon_epic_01_a";

const data = writeExtract({
	english: {
		TID_BEDROCK: "BEDROCK LAVA SHIELD",
		TID_LAVA: "LAVA SHIELD",
		TID_PYRO: "PYRO",
		TID_SPIN: "SPINSICKLE",
		TID_STORM: "STORM WEAVER",
		TID_STORM_DOJO: "Storm Weaver Dojo 0",
		TID_WASP: "BUZZ-KILL",
	},
	tables: {
		battle_kits: [
			entry("Storm", {
				TID: "TID_STORM",
				Weapon: "StormWeapon",
				WeaponsmithLevel: 2,
			}),
			entry("Pyro", {
				TID: "TID_PYRO",
				Weapon: "PyroWeapon",
				WeaponsmithLevel: 3,
			}),
			entry("Lava", {
				TID: "TID_LAVA",
				Weapon: "LavaWeapon",
				WeaponsmithLevel: 4,
			}),
			entry("Wasp", { TID: "TID_WASP", Weapon: "WaspWeapon" }),
		],
		battle_scenes: [
			rift("W00_DG_DOJO_STORM0", {
				TID: "TID_STORM_DOJO",
				TimeInSeconds: 120,
				WorldType: "MocoGym",
			}),
		],
		gear: [
			older("WhirlwindAxe", "pf_storm", "TID_SPIN"),
			attack("StormWeapon", "pf_storm"),
			attack("PyroWeapon", "pf_pyro"),
			older("LavaShield", "pf_lava", "TID_LAVA"),
			attack("LavaWeapon", "pf_lava"),
			older(SKIN_ROW, "pf_lava_bedrock", "TID_BEDROCK"),
			older("BeastMasterStaff", "pf_wasp", "TID_WASP"),
			attack("WaspWeapon", "pf_wasp"),
		],
	},
});
writeFileSync(
	join(data.dir, "tables", `${COSMETICS_TABLE}.json`),
	JSON.stringify([
		{
			name: `cos_${SKIN_ROW}`,
			rows: [
				{
					enabledForPlayers: true,
					gearName: "LavaShield",
					slot: 4,
					TID: "TID_BEDROCK",
				},
			],
		},
	])
);

const listed = buildImport(data).entities.filter(
	(entity) => entity.kind === "weapon" && entity.released
);

describe("the weapon list", () => {
	test("has every kit players can unlock, and nothing else", () => {
		expect(listed.map((entity) => entity.name.toUpperCase()).sort()).toEqual([
			"LAVA SHIELD",
			"PYRO",
			"STORM WEAVER",
		]);
	});

	test("a skin with a gear row of its own is no weapon", () => {
		expect(listed.map((entity) => entity.key)).not.toContain(SKIN_ROW);
	});

	test("a weapon keeps its older row's key, a kit without one takes its attack's", () => {
		expect([...kitWeapons(data).keys()]).toEqual([
			"WhirlwindAxe",
			"PyroWeapon",
			"LavaShield",
		]);
	});
});
