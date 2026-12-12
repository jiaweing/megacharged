import { describe, expect, test } from "bun:test";

import type { DailyJobTarget } from "@mocodb/game-data/daily-jobs";
import type { AreaData } from "@mocodb/game-data/entity";

import { buildImport } from "../src/import/build";
import { lootRowDrops } from "../src/import/daily-jobs";
import { area, entry, writeExtract } from "./import-fixtures";

/*
 * Who a daily job's item comes from, with the 14.4.0 rows of the Soldier Mask
 * job of the Hall Of Idols: the friendly Plump Spirits drop it (a "Soldier"
 * character with a friendly record), the Enormous Spirit names it
 * in a "NoDrop" profile, and the HUGE Papa boss names the Fiery Tooth in one.
 */

const job = (journalMsg: string, resource: string, amount: number) => ({
	journalMsg,
	objectives: [{ amount, resource, type: "resource" }],
});

const built = buildImport(
	writeExtract({
		english: {
			TID_BIG_PAPA: "Big Papa",
			TID_CEREMONIAL: "Hall Of Idols",
			TID_EGGMAP_BOSS: "HUGE Papa",
			TID_JOB: "Collect <AMOUNT> <RESOURCENAME>",
			TID_RESOURCE_DRAGONLINGFRIENDLYSOLDIER_BASE: "Soldier Mask",
			TID_RESOURCE_FIERY_TOOTH: "Fiery Tooth",
			TID_SOLDIER: "Plump Spirit",
			TID_SOLDIER_XXL: "Enormous Spirit",
		},
		maps: {
			c01_m06_w01_oa_ceremonialsquare: {
				scripts: [
					[
						{
							dailyJobCount: 1,
							jobs: [
								job("TID_JOB", "GoblinFriendlySoldier", 20),
								job("TID_JOB", "GoblinRaidBoss2", 5),
							],
							type: "questBag",
						},
					],
				],
				zones: ["z_papa", "z_huge_papa", "z_spirit", "z_big_spirit"],
			},
		},
		tables: {
			battle_scenes: [
				area("c01_m06_w01_oa_CeremonialSquare", { TID: "TID_CEREMONIAL" }),
			],
			characters: [
				entry("DragonlingRaidBoss2", {
					CharacterType: "Boss",
					LootProfile: "DragonlingRaidBoss2",
					TID: "TID_BIG_PAPA",
				}),
				entry("Eggmap_dragonboss", {
					CharacterType: "Boss",
					LootProfile: "DragonlingRaidBoss2NoDrop_BossDungeon",
					TID: "TID_EGGMAP_BOSS",
				}),
				entry("DragonlingFriendlySoldier", {
					CharacterType: "Soldier",
					LootProfile: "DragonlingFriendlySoldier",
					TID: "TID_SOLDIER",
				}),
				entry("DragonlingFriendlySoldierEncounter", {
					CharacterType: "Soldier",
					LootProfile: "DragonlingFriendlySoldier",
					TID: "TID_SOLDIER",
				}),
				entry("DragonlingFriendlySoldierBFXXL", {
					CharacterType: "Soldier",
					LootProfile: "DragonlingFriendlySoldierNoDrop_NPCBF",
					TID: "TID_SOLDIER_XXL",
				}),
			],
			loot_profiles: [
				{
					name: "DragonlingRaidBoss2",
					rows: [
						{
							Guaranteed: true,
							MaxDrop: 1,
							MinDrop: 1,
							Resources: "GoblinRaidBoss2",
						},
					],
				},
				{
					name: "DragonlingRaidBoss2NoDrop_BossDungeon",
					rows: [{ MaxDrop: 1, MinDrop: 1, Resources: "GoblinRaidBoss2" }],
				},
				{
					name: "DragonlingFriendlySoldier",
					rows: [
						{
							Guaranteed: true,
							MaxDrop: 1,
							MinDrop: 1,
							Resources: "GoblinFriendlySoldier",
						},
					],
				},
				{
					name: "DragonlingFriendlySoldierNoDrop_NPCBF",
					rows: [
						{ MaxDrop: 1, MinDrop: 1, Resources: "GoblinFriendlySoldier" },
					],
				},
			],
			resources: [
				entry("GoblinFriendlySoldier", {
					TID: "TID_RESOURCE_DRAGONLINGFRIENDLYSOLDIER_BASE",
				}),
				entry("GoblinRaidBoss2", { TID: "TID_RESOURCE_FIERY_TOOTH" }),
			],
			zones: [
				entry("z_papa", { NPC: "DragonlingRaidBoss2" }),
				entry("z_huge_papa", { NPC: "Eggmap_dragonboss" }),
				entry("z_spirit", { NPC: "DragonlingFriendlySoldier" }),
				entry("z_big_spirit", { NPC: "DragonlingFriendlySoldierBFXXL" }),
			],
		},
		worlds: {
			"6": {
				campaignId: 1,
				code: 6,
				name: "Campaign 1",
				openAreas: [
					{
						code: 1,
						height: 8,
						map: "c01_m06_w01_oa_ceremonialsquare",
						scene: "c01_m06_w01_oa_CeremonialSquare",
						width: 8,
						worldX: 0,
						worldY: 0,
					},
				],
			},
		},
	})
).entities;

const targets = (): DailyJobTarget[] => {
	const hall = built.find(
		(e) => e.kind === "area" && e.key === "c01_m06_w01_oa_CeremonialSquare"
	);
	return ((hall?.data as AreaData | undefined)?.dailyJobs ?? []).flatMap(
		(bag) => bag.jobs.flatMap((daily) => daily.targets)
	);
};
const target = (key: string) => targets().find((t) => t.key === key);

describe("who a daily job's item comes from", () => {
	test("the Soldier Mask comes from the Plump Spirits, linked to their friendly page", () => {
		expect(target("GoblinFriendlySoldier")).toEqual({
			amount: 20,
			key: "GoblinFriendlySoldier",
			name: "Soldier Mask",
			sources: [
				{
					character: "DragonlingFriendlySoldier",
					name: "Plump Spirit",
					ref: { key: "TID_SOLDIER", kind: "friendly" },
				},
			],
		});
	});

	test("a character whose profile names the item without dropping it is no source", () => {
		expect(
			target("GoblinFriendlySoldier")?.sources.map((s) => s.name)
		).not.toContain("Enormous Spirit");
		expect(target("GoblinRaidBoss2")?.sources).toEqual([
			{
				character: "DragonlingRaidBoss2",
				name: "Big Papa",
				ref: { key: "TID_BIG_PAPA", kind: "boss" },
			},
		]);
	});

	test("a loot row drops when it is guaranteed or a weighted pull", () => {
		expect(lootRowDrops({ Guaranteed: true, Resources: "A" })).toBe(true);
		expect(lootRowDrops({ Resources: "A", Weight: 20 })).toBe(true);
		expect(lootRowDrops({ MaxDrop: 1, MinDrop: 1, Resources: "A" })).toBe(
			false
		);
		expect(lootRowDrops({ Resources: "A", Weight: 0 })).toBe(false);
	});
});
