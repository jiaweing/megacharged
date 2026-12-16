import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { CosmeticData } from "@mocodb/game-data/entity";

import { COSMETICS_TABLE } from "../src/cosmetics";
import {
	buildCosmetics,
	cosmeticKind,
	cosmeticModels,
} from "../src/import/cosmetic-items";
import {
	BILLING_PACKAGES,
	cosmeticSources,
	eventEnd,
	gameDate,
} from "../src/import/cosmetic-sources";
import { entry, writeExtract } from "./import-fixtures";

/* Outfits and rides from tables/cosmetics.json, and where the game gives them out. A made-up game. */

const cosmetic = (
	name: string,
	globalId: number,
	row: Record<string, unknown>
) => ({
	name,
	rows: [{ enabledForPlayers: true, GlobalId: globalId, ...row }],
});

const sprintEvent = (
	parameters: Record<string, unknown>,
	extra: Record<string, unknown> = {}
) => ({
	endDateTime: "20271231T000000.000Z",
	name: "S4 - WEAPON PASS - 1 - BAT",
	parameters,
	startDateTime: "20261101T000000.000Z",
	type: "POINT_COLLECTING_EVENT",
	...extra,
});

const skinReward = (id: number) => ({ Skin: { skin: String(id) } });

const data = writeExtract({
	english: {
		TID_BIRD: "Cluckaboo",
		TID_CAPE: "Hero Cape – Red",
		TID_CAPE_B: "Hero Cape – Red",
		TID_GHOST_RIDE: "Ghost Ride",
		TID_HAT: "Party Hat",
		TID_PLACEHOLDER: "a",
		TID_ROOKIE: "Rookie Suit",
		TID_SKIN_SET_BATTY: "BAT",
		TID_SKIN_SET_HEROES: "HERO SQUAD",
		TID_STARTER: "Plain Tee",
		TID_TEST_ONLY: "Test Prize",
		TID_WEAPON_PASS_TITLE_FULL: "<WEAPON> SPRINT",
	},
	events: {
		"event-1-ROOKIE": sprintEvent(
			{
				nameTxt: [{ LanguageCode: "EN", Text: "ROOKIE WEAPON SPRINT" }],
				rewards: [{ __id: 0, freeReward: skinReward(30) }],
			},
			{ name: "FTUE_PASS" }
		),
		"event-2-BAT": sprintEvent({
			code: 401,
			nameTid: "TID_SKIN_SET_BATTY",
			rewards: [
				{ __id: 0, freeReward: { SkinTokens: { count: 100 } } },
				{ __id: 1, premiumReward: skinReward(10) },
				{
					__id: 2,
					freeReward: {
						Bundle: {
							children: [
								{ reward: skinReward(20) },
								{ reward: { PowerGems: { count: 1 } } },
							],
						},
					},
				},
			],
		}),
		"event-3-BAT-PASS": {
			name: "S4 - WEAPON PAID PASS - 1 - BAT",
			parameters: {
				costTypeSelectorObject: {
					PricePoint: { pricePoint: "400200001" },
					Type: "PricePoint",
				},
				offerItems: [{ __id: 0, PcePremium: { pceCode: 401 } }],
			},
			type: "SHOP_OFFER",
		},
		"event-4-TEST": sprintEvent(
			{
				nameTxt: [{ LanguageCode: "EN", Text: "TEST SPRINT" }],
				rewards: [{ __id: 0, freeReward: skinReward(60) }],
			},
			{ name: "TEST_TROFEUM - PORTAL" }
		),
	},
	tables: {
		characters: [
			entry("mount_bird_01", {
				CharacterType: "Mount",
				GraphicsAsset: "sc3d/pf_mount_bird",
			}),
			entry("Bat", { CharacterType: "Monster", GraphicsAsset: "sc3d/pf_bat" }),
		],
		main_quest_step_quests: [
			entry("Meadow_2_Ride_1", {
				MainQuestStep: "Meadow_2_Ride",
				QuestVanityItemReward: "cos_mount_bird_01",
			}),
		],
		main_quest_steps: [entry("Meadow_2_Ride", { MainQuest: "Meadow_2" })],
		pricepoints: [
			{ name: "Free", rows: [{ Tiers: 100 }] },
			{
				name: "mo.co Pass $8.99",
				rows: [
					{ _instanceId: 1, BillingPackages: "offer899", Tiers: 100 },
					{ _instanceId: 1, BillingPackages: "offer999", Tiers: 200 },
				],
			},
		],
	},
});

const writeTable = (name: string, value: unknown) => {
	const path = join(data.dir, "tables", `${name}.json`);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, JSON.stringify(value));
};

writeTable(BILLING_PACKAGES, [
	{ name: "offer899", rows: [{ USD: 899 }] },
	{ name: "offer999", rows: [{ USD: 999 }] },
]);
writeTable(COSMETICS_TABLE, [
	cosmetic("cos_cape_red_female", 11, {
		collection: "HEROES",
		GraphicsAsset: "sc3d/pf_cape_female",
		TID: "TID_CAPE_B",
	}),
	cosmetic("cos_cape_red_male", 10, {
		collection: "HEROES",
		GraphicsAsset: "sc3d/pf_cape_male",
		rarity: 1,
		TID: "TID_CAPE",
	}),
	cosmetic("cos_mount_bird_01", 20, {
		collection: "HEROES",
		rarity: 2,
		slot: -2,
		TID: "TID_BIRD",
	}),
	cosmetic("cos_ghost_mount", 21, { slot: -2, TID: "TID_GHOST_RIDE" }),
	cosmetic("cos_odd_mount_b", 22, {
		gearName: "mount_bird_01",
		slot: -2,
		TID: "TID_PLACEHOLDER",
	}),
	cosmetic("cos_rookie_suit", 30, {
		GraphicsAsset: "sc3d/pf_rookie",
		TID: "TID_ROOKIE",
	}),
	cosmetic("cos_starter_tee", 40, {
		GraphicsAsset: "sc3d/pf_tee",
		starterOutfitCode: 1,
		TID: "TID_STARTER",
	}),
	cosmetic("cos_hat", 50, {
		GraphicsAsset: "sc3d/pf_hat",
		slot: 1,
		TID: "TID_HAT",
	}),
	cosmetic("cos_test_prize", 60, {
		GraphicsAsset: "sc3d/pf_prize",
		TID: "TID_TEST_ONLY",
	}),
]);

const records = buildCosmetics(data);
const byKey = new Map(records.map((record) => [record.key, record]));
const dataOf = (key: string) => byKey.get(key)?.data as CosmeticData;

describe("cosmeticKind", () => {
	test("an outfit has no slot, a ride slot -2, other slots are not shown", () => {
		expect(cosmeticKind({})).toBe("outfit");
		expect(cosmeticKind({ slot: 0 })).toBe("outfit");
		expect(cosmeticKind({ slot: -2 })).toBe("ride");
		expect(cosmeticKind({ slot: 1 })).toBeUndefined();
		expect(cosmeticKind({ slot: 4 })).toBeUndefined();
	});
});

describe("buildCosmetics", () => {
	test("makes outfit and ride records, nothing of other slots", () => {
		expect(byKey.get("cos_cape_red_male")?.kind).toBe("outfit");
		expect(byKey.get("cos_mount_bird_01")?.kind).toBe("ride");
		expect(byKey.has("cos_hat")).toBe(false);
	});

	test("keeps one of an outfit's cuts with the same name, the one with a source", () => {
		expect(byKey.get("cos_cape_red_male")?.released).toBe(true);
		expect(byKey.get("cos_cape_red_female")?.released).toBe(false);
	});

	test("a ride needs its Mount character, by gearName or by its own name", () => {
		expect(byKey.get("cos_mount_bird_01")?.released).toBe(true);
		expect(byKey.get("cos_ghost_mount")?.released).toBe(false);
		expect(byKey.get("cos_ghost_mount")?.releaseRule).toContain(
			"no ride character in the game files"
		);
	});

	test("hides a placeholder one-letter name", () => {
		expect(byKey.get("cos_odd_mount_b")?.released).toBe(false);
		expect(byKey.get("cos_odd_mount_b")?.releaseRule).toContain(
			"placeholder English name"
		);
	});

	test("carries rarity and set", () => {
		expect(dataOf("cos_cape_red_male").rarity).toBe("Epic");
		expect(dataOf("cos_cape_red_male").collection).toBe("Hero Squad");
		expect(dataOf("cos_mount_bird_01").rarity).toBe("Legendary");
		expect(dataOf("cos_rookie_suit").rarity).toBe("Basic");
	});

	test("models are made of shown outfits and rides only", () => {
		const models = cosmeticModels(data);
		expect(models.get("cos_cape_red_male")).toEqual({
			kind: "outfit",
			prefab: "sc3d/pf_cape_male",
		});
		expect(models.get("cos_mount_bird_01")).toEqual({
			kind: "ride",
			prefab: "sc3d/pf_mount_bird",
		});
		expect(models.has("cos_cape_red_female")).toBe(false);
		expect(models.has("cos_ghost_mount")).toBe(false);
		expect(models.has("cos_hat")).toBe(false);
	});
});

describe("cosmeticSources", () => {
	const sources = cosmeticSources(data);

	test("a premium sprint reward carries its pass price from the price point", () => {
		expect(sources.get("cos_cape_red_male")).toEqual([
			{
				ends: "2027-12-31",
				name: "Bat Sprint",
				passUsCents: 899,
				reward: 2,
				starts: "2026-11-01",
				track: "premium",
				type: "sprint",
			},
		]);
	});

	test("finds a skin inside a bundle, and the story quest that gives it", () => {
		expect(sources.get("cos_mount_bird_01")).toEqual([
			{
				ends: "2027-12-31",
				name: "Bat Sprint",
				reward: 3,
				starts: "2026-11-01",
				track: "free",
				type: "sprint",
			},
			{ quest: { key: "Meadow_2", kind: "storyQuest" }, type: "storyQuest" },
		]);
	});

	test("names a sprint by its own English name without a set", () => {
		expect(sources.get("cos_rookie_suit")?.[0]).toMatchObject({
			name: "Rookie Weapon Sprint",
			reward: 1,
			track: "free",
		});
	});

	test("starter outfits, and nothing from test events", () => {
		expect(sources.get("cos_starter_tee")).toEqual([{ type: "starter" }]);
		expect(sources.has("cos_test_prize")).toBe(false);
		expect(sources.has("cos_hat")).toBe(false);
	});

	test("records carry their sources", () => {
		expect(dataOf("cos_starter_tee").sources).toEqual([{ type: "starter" }]);
		expect(dataOf("cos_cape_red_female").sources).toBeUndefined();
	});

	test("an end many years off is no end", () => {
		expect(eventEnd("2025-12-18", "2036-12-18")).toBeUndefined();
		expect(eventEnd("2026-11-01", "2027-12-31")).toBe("2027-12-31");
		expect(eventEnd(undefined, "2027-12-31")).toBe("2027-12-31");
	});

	test("gameDate reads the game's date form", () => {
		expect(gameDate("20261101T000000.000Z")).toBe("2026-11-01");
		expect(gameDate("soon")).toBeUndefined();
		expect(gameDate(undefined)).toBeUndefined();
	});
});
