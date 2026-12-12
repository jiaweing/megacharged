import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import type { GearData, WeaponSkinData } from "@mocodb/game-data/entity";

import { COSMETICS_TABLE } from "../src/cosmetics";
import {
	buildWeaponSkins,
	goldenKey,
	isDefaultSkin,
	skinRelease,
} from "../src/import/weapon-skins";
import { draft } from "./art-link-fixtures";
import { entry, writeExtract } from "./import-fixtures";

/* Weapon skins from tables/cosmetics.json. A made-up game. */

const skin = (name: string, row: Record<string, unknown>) => ({
	name,
	rows: [{ enabledForPlayers: true, slot: 4, ...row }],
});

const data = writeExtract({
	english: {
		TID_BAT: "Kraken Bat",
		TID_DEFAULT: "Sword",
		TID_HAT: "Party Hat",
		TID_KIT: "Sword Skin",
		TID_SECRET: "Secret Bat",
		TID_SKIN_SET_DEEPSEA: "DEEP SEA CREW",
	},
	tables: {
		gear: [
			entry("Sword", {
				ForPlayer: true,
				GraphicsAsset: "pf_sword",
				Type: "Weapon",
			}),
			entry("SwordKit", {
				ForPlayer: true,
				GraphicsAsset: "pf_sword",
				Type: "Weapon",
			}),
		],
	},
});
writeFileSync(
	join(data.dir, "tables", `${COSMETICS_TABLE}.json`),
	JSON.stringify([
		skin("cos_weaponskin_01_sword", { group: "cos_sword", TID: "TID_DEFAULT" }),
		skin("cos_bat_epic", {
			collection: "SEAMONSTERS",
			group: "cos_sword",
			rarity: 1,
			TID: "TID_BAT",
		}),
		skin("cos_kit_skin", {
			collection: "DEEPSEA",
			gearName: "SwordKit",
			TID: "TID_KIT",
		}),
		skin("cos_secret_bat", {
			enabledForPlayers: false,
			group: "cos_sword",
			TID: "TID_SECRET",
		}),
		skin("cos_no_text", { group: "cos_sword" }),
		{
			name: "cos_hat",
			rows: [{ enabledForPlayers: true, slot: 1, TID: "TID_HAT" }],
		},
	])
);

const sword = draft("weapon", "Sword", { gearType: "Weapon", levels: [] });
const records = buildWeaponSkins(data, [sword]);
const byKey = new Map(records.map((record) => [record.key, record]));

describe("buildWeaponSkins", () => {
	test("makes a record and a golden record for every skin, only a golden one for the default", () => {
		expect([...byKey.keys()].sort()).toEqual(
			[
				"cos_bat_epic",
				goldenKey("cos_bat_epic"),
				"cos_kit_skin",
				goldenKey("cos_kit_skin"),
				"cos_no_text",
				goldenKey("cos_no_text"),
				"cos_secret_bat",
				goldenKey("cos_secret_bat"),
				goldenKey("cos_weaponskin_01_sword"),
			].sort()
		);
		expect(byKey.has("cos_hat")).toBe(false);
	});

	test("links a skin to its weapon by group or by the kit weapon's prefab", () => {
		const bat = byKey.get("cos_bat_epic")?.data as WeaponSkinData | undefined;
		expect(bat?.weapon).toEqual({ key: "Sword", kind: "weapon" });
		expect(bat?.rarity).toBe("Epic");
		expect(bat?.collection).toBe("Seamonsters");
		expect(bat?.goldenVariant).toEqual({
			key: goldenKey("cos_bat_epic"),
			kind: "weaponSkin",
		});
		const kit = byKey.get("cos_kit_skin")?.data as WeaponSkinData | undefined;
		expect(kit?.weapon).toEqual({ key: "Sword", kind: "weapon" });
		expect(kit?.rarity).toBe("Basic");
		// The set's own English name, else its code.
		expect(kit?.collection).toBe("Deep Sea Crew");
	});

	test("a golden record points back to its skin", () => {
		const golden = byKey.get(goldenKey("cos_bat_epic"));
		expect(golden?.name).toBe("Kraken Bat (Golden)");
		const goldenData = golden?.data as WeaponSkinData | undefined;
		expect(goldenData?.golden).toBe(true);
		expect(goldenData?.base).toEqual({
			key: "cos_bat_epic",
			kind: "weaponSkin",
		});
		const plainGolden = byKey.get(goldenKey("cos_weaponskin_01_sword"));
		expect(plainGolden?.name).toBe("Sword (Golden)");
		const plainData = plainGolden?.data as WeaponSkinData | undefined;
		expect(plainData?.golden).toBe(true);
		expect(plainData?.base).toBeUndefined();
	});

	test("hides skins not enabled for players or without an English name", () => {
		expect(byKey.get("cos_secret_bat")?.released).toBe(false);
		expect(byKey.get(goldenKey("cos_secret_bat"))?.released).toBe(false);
		expect(byKey.get("cos_no_text")?.released).toBe(false);
		expect(byKey.get("cos_bat_epic")?.released).toBe(true);
	});

	test("the weapon lists its released skins and golden variants", () => {
		const gear = sword.data as GearData;
		expect(gear.skins?.map((ref) => ref.key).sort()).toEqual([
			"cos_bat_epic",
			"cos_kit_skin",
		]);
		expect(gear.goldenSkins?.map((ref) => ref.key).sort()).toEqual(
			[
				goldenKey("cos_bat_epic"),
				goldenKey("cos_kit_skin"),
				goldenKey("cos_weaponskin_01_sword"),
			].sort()
		);
	});
});

describe("skin helpers", () => {
	test("isDefaultSkin knows a weapon's plain look", () => {
		expect(isDefaultSkin("cos_weaponskin_01_sword")).toBe(true);
		expect(isDefaultSkin("cos_bat_epic")).toBe(false);
	});

	test("skinRelease names every reason a skin is hidden", () => {
		expect(
			skinRelease("cos_bat", { enabledForPlayers: true }, true).released
		).toBe(true);
		expect(skinRelease("cos_bat", {}, false).rule).toBe(
			"hidden: not enabled for players, no English name"
		);
	});
});
