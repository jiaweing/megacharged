import { describe, expect, test } from "bun:test";

import type { AreaData, CreatureData } from "@mocodb/game-data/entity";

import { buildImport } from "../src/import/build";
import type { DraftEntity } from "../src/import/entity-factory";
import { area, entry, rift, writeExtract } from "./import-fixtures";

/* A made-up game with one case per gate rule. No real game data. */

const openArea = (scene: string) => ({
	code: 1,
	height: 8,
	map: scene.toLowerCase(),
	scene,
	width: 8,
	worldX: 0,
	worldY: 0,
});

const weapon = (name: string) =>
	entry(name, {
		EstimatedXpLevel: 1,
		ForPlayer: true,
		TID: "TID_SWORD",
		Type: "Weapon",
	});

const built = buildImport(
	writeExtract({
		english: {
			TID_BARN: "Barn",
			TID_CODE: "W01 DG HALL",
			TID_FIELD: "Field",
			TID_FORK: "Fork Test",
			TID_GRUB_BOSS: "Grub",
			TID_GRUB_KING: "Grub King",
			TID_GRUB_RANGED: "Grub",
			TID_GRUB_SMALL: "GRUB",
			TID_GYM: "Gym",
			TID_MAZE: "Maze",
			TID_MEADOW: "Meadow",
			TID_PIT: "Pit",
			TID_START: "First Steps",
			TID_SWORD: "Sword",
			TID_VAULT: "Vault",
		},
		maps: {
			w01_meadow: {
				prefabs: [
					"pf_moco_station",
					"pf_generic_npc_andrei_test2",
					"pf_viewpoint",
				],
				zones: ["z_small", "z_ranged", "z_king", "z_boss"],
			},
		},
		tables: {
			battle_scenes: [
				area("W01_MEADOW_PROTO", { TID: "TID_MEADOW" }),
				area("W01_MEADOW", { TID: "TID_MEADOW" }),
				area("W01_MEADOW_OBJECTIVE", { TID: "TID_MEADOW" }),
				area("SLICE1_JOSHTEST", { TID: "TID_MEADOW" }),
				area("W01_BARN", {
					SceneJSON: "scene/w01_barn_testground.json",
					TID: "TID_BARN",
				}),
				area("Gym", { isDpsDummyMap: true, TID: "TID_GYM" }),
				area("TutorialStart", { TID: "TID_START" }),
				area("TutorialOld", { TID: "TID_START" }),
				area("W01_FIELD", { TID: "TID_FIELD" }),
				area("W01_FIELD_campaign", { TID: "TID_FIELD" }),
				area("c01_m01_Field", { TID: "TID_FIELD" }),
				rift("W01_DG_HALL", { TID: "TID_CODE" }),
				rift("Fork", { TID: "TID_FORK" }),
				rift("Maze", {
					IconAsset: "sc/maps.sc#mapbg_placeholder",
					TID: "TID_MAZE",
				}),
				rift("W01_DG_PIT", { TID: "TID_PIT" }),
				rift("W01_DG_PIT_GATE", { TID: "TID_PIT" }),
				rift("W01_DG_PIT_T1", {
					oneButtonDifficulty: 1,
					TID: "TID_PIT",
					TimeInSeconds: 3600,
				}),
				rift("W01_DG_PIT_T2", {
					oneButtonDifficulty: 2,
					TID: "TID_PIT",
					TimeInSeconds: 3600,
				}),
				rift("W01_DG_PIT_1MIN", {
					oneButtonDifficulty: 1,
					TID: "TID_PIT",
					TimeInSeconds: 60,
				}),
				rift("W01_DG_VAULT", { TID: "TID_VAULT" }),
				rift("W01_DG_VAULT_T2", { oneButtonDifficulty: 2, TID: "TID_VAULT" }),
			],
			characters: [
				entry("GrubSmall", { CharacterType: "Normal", TID: "TID_GRUB_SMALL" }),
				entry("GrubRanged", {
					CharacterType: "Normal",
					TID: "TID_GRUB_RANGED",
				}),
				entry("GrubKing", { CharacterType: "Boss", TID: "TID_GRUB_KING" }),
				entry("BigGrub", { CharacterType: "Boss", TID: "TID_GRUB_BOSS" }),
			],
			gear: [weapon("Sword"), weapon("ExoSword")],
			main_quest_step_quests: [entry("Quest1", { QuestLocCond: "W01_FIELD" })],
			tutorial_steps: [entry("Step1", { ForcedBattleScene: "TutorialStart" })],
			zones: [
				entry("z_small", { NPC: "GrubSmall" }),
				entry("z_ranged", { NPC: "GrubRanged" }),
				entry("z_king", { NPC: "GrubKing" }),
				entry("z_boss", { NPC: "BigGrub" }),
			],
		},
		worlds: {
			"2": {
				code: 2,
				disabled: true,
				openAreas: [openArea("W01_FIELD"), openArea("W01_FIELD_campaign")],
			},
			"6": {
				campaignId: 1,
				code: 6,
				name: "Campaign 1",
				openAreas: [openArea("c01_m01_Field")],
			},
		},
	})
).entities;

const find = (kind: string, key: string): DraftEntity => {
	const entity = built.find((e) => e.kind === kind && e.key === key);
	if (!entity) {
		throw new Error(`no ${kind} ${key}`);
	}
	return entity;
};

const shown = (kind: string): string[] =>
	built
		.filter((e) => e.kind === kind && e.released)
		.map((e) => e.key)
		.sort();

describe("scene rules", () => {
	test.each([
		["W01_MEADOW_PROTO", "test or prototype name"],
		["SLICE1_JOSHTEST", "test or prototype name"],
		["W01_BARN", "test or prototype name"],
		["Gym", "isDpsDummyMap"],
		["TutorialOld", "tutorial scene that no quest or tutorial step uses"],
		["W01_FIELD_campaign", "only in a disabled or debug world file"],
	])("area %s is hidden: %s", (key, reason) => {
		const entity = find("area", key);
		expect(entity.released).toBe(false);
		expect(entity.releaseRule).toContain(reason);
	});

	test.each([
		["W01_DG_HALL", "English name is still the scene code"],
		["Fork", "test or prototype name"],
		["Maze", "placeholder picture"],
	])("rift %s is hidden: %s", (key, reason) => {
		const entity = find("rift", key);
		expect(entity.released).toBe(false);
		expect(entity.releaseRule).toContain(reason);
	});

	test("the tutorial area the tutorial steps use stays", () => {
		expect(find("area", "TutorialStart").released).toBe(true);
	});

	test("an area of a disabled world file stays when a main quest sends players there", () => {
		expect(find("area", "W01_FIELD").released).toBe(true);
	});

	test("only these areas are shown", () => {
		expect(shown("area")).toEqual([
			"TutorialStart",
			"W01_FIELD",
			"W01_MEADOW",
			"c01_m01_Field",
		]);
	});
});

describe("records with the same name", () => {
	test("a copy that no game flag tells apart is hidden", () => {
		const copy = find("area", "W01_MEADOW_OBJECTIVE");
		expect(copy.released).toBe(false);
		expect(copy.releaseRule).toBe(
			"hidden: same name and game flags as W01_MEADOW"
		);
		expect(find("rift", "W01_DG_PIT_GATE").releaseRule).toBe(
			"hidden: same name and game flags as W01_DG_PIT"
		);
		expect(find("weapon", "ExoSword").releaseRule).toBe(
			"hidden: same name and game flags as Sword"
		);
		expect(shown("weapon")).toEqual(["Sword"]);
	});

	test("the campaign copy of an area is named after its campaign", () => {
		expect(find("area", "W01_FIELD").variant).toBeUndefined();
		const copy = find("area", "c01_m01_Field");
		expect(copy.variant).toBe("Campaign 1");
		expect(copy.slug).toBe("field-campaign-1");
		expect(copy.searchText).toContain("campaign 1");
	});

	test("rift tiers and time limits become variants", () => {
		const variants = Object.fromEntries(
			built
				.filter((e) => e.kind === "rift" && e.released)
				.map((e) => [e.key, [e.variant, e.slug]])
		);
		expect(variants).toEqual({
			W01_DG_PIT: ["3 min", "pit-3-min"],
			W01_DG_PIT_1MIN: ["1 min, Tier 1", "pit-1-min-tier-1"],
			W01_DG_PIT_T1: ["60 min, Tier 1", "pit-60-min-tier-1"],
			W01_DG_PIT_T2: ["60 min, Tier 2", "pit-60-min-tier-2"],
			W01_DG_VAULT: [undefined, "vault"],
			W01_DG_VAULT_T2: ["Tier 2", "vault-tier-2"],
		});
	});

	test("a variant changes the content hash", () => {
		expect(find("rift", "W01_DG_PIT_T1").contentHash).not.toBe(
			find("rift", "W01_DG_PIT_T2").contentHash
		);
	});

	test("no two shown records of a kind share name and variant, or a slug", () => {
		const names = new Set<string>();
		const slugs = new Set<string>();
		for (const entity of built.filter((e) => e.released)) {
			const name = `${entity.kind}|${entity.name}|${entity.variant ?? ""}`;
			const slug = `${entity.kind}/${entity.slug}`;
			expect(names.has(name)).toBe(false);
			expect(slugs.has(slug)).toBe(false);
			names.add(name);
			slugs.add(slug);
		}
	});

	test("a shown record gets the clean slug, a hidden one before it the numbered one", () => {
		expect(find("area", "W01_MEADOW").slug).toBe("meadow");
		expect(find("area", "W01_MEADOW_PROTO").slug).not.toBe("meadow");
	});
});

describe("monsters with one name", () => {
	test("characters of one kind with the same English name are one record", () => {
		expect(shown("monster")).toEqual(["TID_GRUB_SMALL"]);
		const grub = find("monster", "TID_GRUB_SMALL");
		expect(grub.name).toBe("Grub");
		expect(
			(grub.data as CreatureData).variants.map((v) => v.character)
		).toEqual(["GrubRanged", "GrubSmall"]);
	});

	test("a boss with a monster's name is still its own record", () => {
		expect(shown("boss")).toEqual(["TID_GRUB_BOSS", "TID_GRUB_KING"]);
	});

	test("map markers point at the merged record", () => {
		const markers = (find("area", "W01_MEADOW").data as AreaData).map?.markers;
		expect(
			markers?.filter((m) => m.layer === "monster").map((m) => m.ref?.key)
		).toEqual(["TID_GRUB_SMALL", "TID_GRUB_SMALL"]);
	});
});

test("props with a test name are not landmarks; the others keep their ids", () => {
	const markers = (find("area", "W01_MEADOW").data as AreaData).map?.markers;
	expect(
		markers?.filter((m) => m.layer === "poi").map((m) => [m.id, m.label])
	).toEqual([
		["p0", "moco station"],
		["p2", "viewpoint"],
	]);
});
