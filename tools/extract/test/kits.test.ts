import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { COSMETICS_TABLE } from "../src/cosmetics";
import { buildImport } from "../src/import/build";
import type { DraftEntity } from "../src/import/entity-factory";
import { gearRelease } from "../src/import/gear";
import { kitAccess, LOCKED_KIT } from "../src/import/kits";
import { goldenKey } from "../src/import/weapon-skins";
import { entry, rift, writeExtract } from "./import-fixtures";

/*
 * Battle kits players cannot unlock and the records that belong only to them
 * (src/import/kits.ts). A made-up game: a kit unlocked at the Weaponsmith, a
 * starting kit with only battle_kit_levels rows, a disabled kit, and two kits
 * with neither (Buzz-Kill and CPU Bomb, not out yet), with the legacy weapon
 * rows, skins and dojos of each.
 */

const weapon = (
	name: string,
	prefab: string,
	tid: string,
	row: Record<string, unknown> = {}
) =>
	entry(name, {
		EstimatedXpLevel: 5,
		ForPlayer: true,
		GraphicsAsset: prefab,
		TID: tid,
		Type: "Weapon",
		...row,
	});

/** A kit's own attack row: for players, but not in the progression. */
const attack = (name: string, prefab: string) =>
	entry(name, { ForPlayer: true, GraphicsAsset: prefab, Type: "Weapon" });

const gym = (name: string, tid: string) =>
	rift(name, { TID: tid, TimeInSeconds: 120, WorldType: "MocoGym" });

const skin = (name: string, row: Record<string, unknown>) => ({
	name,
	rows: [{ enabledForPlayers: true, slot: 4, ...row }],
});

const data = writeExtract({
	english: {
		TID_BOMB: "CPU BOMB",
		TID_BOMB_ATTACK: "TRUST THE PROCESS",
		TID_BOW: "SPEEDSHOT",
		TID_CLOSED: "OLD STAFF",
		TID_FLAMING: "Flaming Buzz-Kill – Molten Scarlet",
		TID_FLAMING_BOW: "Flaming Speedshot – Molten Scarlet",
		TID_HAMMER: "HEAD BANGER",
		TID_HAMMER_DOJO: "Head Banger Dojo 0",
		TID_HAMMER_SKIN: "Spiky Head Banger",
		TID_WASP: "BUZZ-KILL",
		TID_WASP_DOJO: "Buzz-Kill Dojo 0",
		TID_WASP_SKIN: "Royal Buzz-Kill",
	},
	tables: {
		battle_kit_levels: [
			entry("BowLevel1", { BattleKit: "Bow" }),
			entry("BowLevel2", { BattleKit: "Bow" }),
		],
		battle_kits: [
			entry("Hammer", {
				TID: "TID_HAMMER",
				Weapon: "HammerWeapon",
				WeaponsmithLevel: 2,
			}),
			entry("Bow", { TID: "TID_BOW", Weapon: "BowWeapon" }),
			entry("Closed", {
				Disabled: true,
				TID: "TID_CLOSED",
				Weapon: "ClosedWeapon",
				WeaponsmithLevel: 3,
			}),
			entry("Wasp", { TID: "TID_WASP", Weapon: "WaspWeapon" }),
			entry("Bombs", { TID: "TID_BOMB", Weapon: "BombsWeapon" }),
		],
		battle_scenes: [
			gym("W00_DG_DOJO_HEADBANGER0", "TID_HAMMER_DOJO"),
			gym("W00_DG_DOJO_WASP0", "TID_WASP_DOJO"),
		],
		gear: [
			weapon("BlessedStaff", "pf_hammer", "TID_HAMMER"),
			attack("HammerWeapon", "pf_hammer"),
			weapon("SingleBow", "pf_bow", "TID_BOW"),
			attack("BowWeapon", "pf_bow"),
			weapon("OldStaff", "pf_closed", "TID_CLOSED"),
			attack("ClosedWeapon", "pf_closed"),
			weapon("BeastMasterStaff", "pf_wasp", "TID_WASP"),
			attack("WaspWeapon", "pf_wasp"),
			/* The kit's attack is a progression row of its own. */
			weapon("BombsWeapon", "pf_bombs2", "TID_BOMB_ATTACK"),
		],
	},
});
writeFileSync(
	join(data.dir, "tables", `${COSMETICS_TABLE}.json`),
	JSON.stringify([
		skin("cos_weaponskin_01_beastmasterweapon", {
			gearName: "BeastMasterStaff",
			group: "cos_beastmasterstaff",
			TID: "TID_WASP",
		}),
		skin("cos_royal_wasp", { gearName: "WaspWeapon", TID: "TID_WASP_SKIN" }),
		skin("cos_flaming_wasp", {
			group: "cos_h0005_tere_weapon_basic_01",
			TID: "TID_FLAMING",
		}),
		skin("cos_flaming_bow", {
			group: "cos_h0005_tere_weapon_basic_02",
			TID: "TID_FLAMING_BOW",
		}),
		skin("cos_spiky_hammer", {
			group: "cos_blessedstaff",
			TID: "TID_HAMMER_SKIN",
		}),
	])
);

const { entities } = buildImport(data);

const byKey = (key: string): DraftEntity => {
	const found = entities.find((entity) => entity.key === key);
	if (!found) {
		throw new Error(`no record ${key}`);
	}
	return found;
};

describe("kits players can unlock", () => {
	test("a Weaponsmith level or battle_kit_levels rows unlock a kit; Disabled or neither does not", () => {
		const kits = kitAccess(data);
		expect(
			["Hammer", "Bow", "Closed", "Wasp", "Bombs"].map((kit) =>
				kits.canUnlock(kit)
			)
		).toEqual([true, true, false, false, false]);
	});
});

describe("records of kits players cannot unlock", () => {
	test("a weapon wearing the prefab of an unlockable kit's attack is released", () => {
		expect(byKey("BlessedStaff").released).toBe(true);
		expect(byKey("SingleBow").released).toBe(true);
	});

	test("a weapon of a kit nobody can unlock is hidden, by prefab or as the kit's own attack", () => {
		for (const key of ["BeastMasterStaff", "BombsWeapon", "OldStaff"]) {
			expect(byKey(key).released).toBe(false);
			expect(byKey(key).releaseRule).toContain(LOCKED_KIT);
		}
	});

	test("skins of such a kit are hidden, by gearName, group or the kit name they carry", () => {
		for (const key of [
			goldenKey("cos_weaponskin_01_beastmasterweapon"),
			"cos_royal_wasp",
			goldenKey("cos_royal_wasp"),
			"cos_flaming_wasp",
			goldenKey("cos_flaming_wasp"),
		]) {
			expect(byKey(key).released).toBe(false);
		}
		expect(byKey("cos_royal_wasp").releaseRule).toContain(LOCKED_KIT);
		expect(byKey("cos_flaming_bow").released).toBe(true);
		expect(byKey("cos_spiky_hammer").released).toBe(true);
	});

	test("a dojo named after such a kit is hidden, by the kit's row or English name", () => {
		expect(byKey("W00_DG_DOJO_WASP0").released).toBe(false);
		expect(byKey("W00_DG_DOJO_WASP0").releaseRule).toContain(LOCKED_KIT);
		/* Hidden here for having nothing to fight on its made-up map, not for its kit. */
		expect(byKey("W00_DG_DOJO_HEADBANGER0").releaseRule).not.toContain(
			LOCKED_KIT
		);
		const kits = kitAccess(data);
		expect(kits.dojoLocked("W00_DG_DOJO_HEADBANGER0")).toBe(false);
		expect(kits.dojoLocked("W00_DG_DOJO_HAMMER2_ALT")).toBe(false);
		expect(kits.dojoLocked("W00_DG_DOJO_BUZZKILL1")).toBe(true);
		expect(kits.dojoLocked("W00_DG_DOJO_SPIN3")).toBe(false);
	});

	test("gearRelease names the locked kit among its reasons", () => {
		expect(
			gearRelease(
				"weapon",
				"BeastMasterStaff",
				{ EstimatedXpLevel: 5, ForPlayer: true },
				true,
				true
			).rule
		).toBe(`hidden: ${LOCKED_KIT}`);
	});
});
