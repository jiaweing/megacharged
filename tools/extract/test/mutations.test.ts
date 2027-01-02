import { describe, expect, test } from "bun:test";
import type { GearData } from "@mocodb/game-data/entity";

import { buildImport } from "../src/import/build";
import { entry, writeExtract } from "./import-fixtures";

/*
 * Weapon mutations (src/import/mutations.ts) and what a weapon takes to
 * unlock (gear.ts). A made-up game: two kits players can unlock, whose dash
 * mutations share a name, and a third nobody can unlock.
 */

const mutation = (
	name: string,
	source: string,
	target: string,
	level: number
) =>
	entry(name, {
		ChaosEnergyCost: 1000,
		LevelRequirement: level,
		SourceGear: source,
		TargetGear: target,
	});

const kit = (name: string, level?: number) =>
	entry(name, {
		Gear1: `${name}Dash`,
		TID: `TID_${name.toUpperCase()}`,
		Weapon: `${name}Weapon`,
		...(level === undefined ? {} : { WeaponsmithLevel: level }),
	});

const gearOf = (name: string) => [
	entry(`${name}Weapon`, {
		ForPlayer: true,
		GraphicsAsset: `pf_${name}`,
		TID: `TID_${name.toUpperCase()}_ATTACK`,
		Type: "Weapon",
	}),
	entry(`${name}Dash`, { TID: "TID_DASH", Type: "Skill" }),
	entry(`${name}DashMutant`, { TID: "TID_DASH_MUTANT", Type: "Skill" }),
];

const data = writeExtract({
	english: {
		TID_BOW: "PAPER BOW",
		TID_BOW_ATTACK: "Paper Arrow",
		TID_BOW_ATTACK_MUTANT: "PAPER STORM",
		TID_BOW_ATTACK_MUTANT_DESC: "<c1>Shoots</c> a storm of paper.",
		TID_DASH: "Dash",
		TID_DASH_MUTANT: "DASH (MUTANT)",
		TID_HAMMER: "TIN HAMMER",
		TID_HAMMER_ATTACK: "Tin Smash",
		TID_LOCKED: "SECRET SPOON",
		TID_LOCKED_ATTACK: "Secret Scoop",
	},
	tables: {
		battle_kit_levels: [
			entry("Bow_unlock", { BattleKit: "Bow", ChaosEnergyCost: 30, Level: 1 }),
			entry("Bow_2", { BattleKit: "Bow", ChaosEnergyCost: 9999, Level: 2 }),
			entry("Hammer_unlock", {
				BattleKit: "Hammer",
				ChaosEnergyCost: 1600,
				Level: 1,
			}),
		],
		battle_kits: [kit("Bow"), kit("Hammer", 4), kit("Locked")],
		gear: [
			...gearOf("Bow"),
			entry("BowStorm", { TID: "TID_BOW_ATTACK_MUTANT", Type: "Weapon" }),
			...gearOf("Hammer"),
			entry("NamelessMutant", { Type: "Skill" }),
			...gearOf("Locked"),
		],
		gear_mutations: [
			mutation("BowDashMutation", "BowDash", "BowDashMutant", 6),
			mutation("BowAttackMutation", "BowWeapon", "BowStorm", 2),
			mutation("HammerDashMutation", "HammerDash", "HammerDashMutant", 2),
			mutation("HammerNameless", "HammerWeapon", "NamelessMutant", 4),
			mutation("LockedDashMutation", "LockedDash", "LockedDashMutant", 2),
		],
	},
});

const { entities } = buildImport(data);
const find = (kind: string, key: string) =>
	entities.find((item) => item.kind === kind && item.key === key);

describe("weapon mutations", () => {
	test("a mutation names its weapon, what it changes and what it needs", () => {
		const storm = find("mutation", "BowAttackMutation");
		expect(storm).toMatchObject({
			data: {
				chaosEnergy: 1000,
				level: 2,
				sourceName: "Paper Arrow",
				weapon: { key: "BowWeapon", kind: "weapon" },
			},
			description: "Shoots a storm of paper.",
			released: true,
		});
		expect(storm?.name.toUpperCase()).toBe("PAPER STORM");
	});

	test("the same mutation name of two weapons is told apart by the weapon", () => {
		const variants = ["BowDashMutation", "HammerDashMutation"].map((key) =>
			find("mutation", key)?.variant?.toUpperCase()
		);
		expect(variants).toEqual(["PAPER BOW", "TIN HAMMER"]);
	});

	test("one without a name or of a locked weapon stays hidden", () => {
		expect(find("mutation", "HammerNameless")?.released).toBe(false);
		expect(find("mutation", "LockedDashMutation")?.released).toBe(false);
	});

	test("a weapon lists its released mutations by level", () => {
		const listOf = (key: string) =>
			(find("weapon", key)?.data as GearData | undefined)?.mutations?.map(
				(ref) => ref.key
			);
		expect(listOf("BowWeapon")).toEqual([
			"BowAttackMutation",
			"BowDashMutation",
		]);
		expect(listOf("HammerWeapon")).toEqual(["HammerDashMutation"]);
	});
});

test("a weapon says what it takes to unlock, and nothing of later levels", () => {
	const bow = find("weapon", "BowWeapon")?.data as GearData | undefined;
	expect(bow?.buildCost).toBe(30);
	expect(bow?.unlockLevel).toBeUndefined();
	expect(find("weapon", "HammerWeapon")?.data).toMatchObject({
		buildCost: 1600,
		unlockLevel: 4,
	});
});
