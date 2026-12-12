import { describe, expect, test } from "bun:test";

import type { DailyJobBag } from "@mocodb/game-data/daily-jobs";
import type { AreaData } from "@mocodb/game-data/entity";

import { buildImport } from "../src/import/build";
import { jobItemKeys } from "../src/import/daily-jobs";
import { type DraftEntity, hashContent } from "../src/import/entity-factory";
import { area, entry, writeExtract } from "./import-fixtures";

/* Daily job pools from the "questBag" steps of the area maps. A made-up game. */

const openArea = (scene: string) => ({
	code: 1,
	height: 8,
	map: scene.toLowerCase(),
	scene,
	width: 8,
	worldX: 0,
	worldY: 0,
});

const job = (journalMsg: string, resource: string, amount: number) => ({
	activeMsg: `${journalMsg}_ACTIVE`,
	endMsg: "TID_THANKS",
	journalMsg,
	msg: `${journalMsg}_CTA`,
	objectives: [{ amount, resource, type: "resource" }],
	startMsg: "TID_START",
});

const bag = {
	dailyJobCount: 2,
	jobs: [
		job("TID_JOB_SHARED", "GrubFang", 20),
		job("TID_JOB_SHARED", "Berry", 5),
		job("TID_JOB_NO_TEXT", "GrubFang", 3),
		{ journalMsg: "TID_JOB_SHARED", objectives: [{ code: 1, type: "meet" }] },
	],
	rewards: [
		{ amount: 2000, type: "xp" },
		{ amount: 5, resource: "Coin", type: "resource" },
		{ amount: 0, type: "xp" },
	],
	type: "questBag",
};

const built = buildImport(
	writeExtract({
		english: {
			TID_COIN: "COIN",
			TID_FIELD: "Field",
			TID_GRUB: "Grub",
			TID_HIDDEN: "Hidden Field",
			TID_JOB_SHARED: "Collect <AMOUNT> <RESOURCENAME>",
			TID_LURKER: "Lurker",
			TID_RES_BERRY: "SUN BERRY",
			TID_RES_FANG: "GRUB FANG",
		},
		maps: {
			c01_m01_field: {
				scripts: [{ encounters: [] }, [{ type: "message" }, bag]],
				zones: ["z_grub"],
			},
			c01_m09_hidden: { scripts: [[bag]] },
		},
		tables: {
			battle_scenes: [
				area("c01_m01_Field", { TID: "TID_FIELD" }),
				area("c01_m09_Hidden", { TID: "TID_HIDDEN", WorldType: "Testing" }),
			],
			characters: [
				entry("Grub", {
					CharacterType: "Normal",
					LootProfile: "GrubLoot",
					TID: "TID_GRUB",
				}),
				entry("GrubHard", {
					CharacterType: "Normal",
					LootProfile: "GrubLoot",
					TID: "TID_GRUB",
				}),
				entry("Lurker", {
					CharacterType: "Normal",
					LootProfile: "GrubLoot",
					TID: "TID_LURKER",
				}),
			],
			loot_profiles: [
				{
					name: "GrubLoot",
					rows: [
						{ Guaranteed: true, Resources: "Coin" },
						{ Guaranteed: true, Resources: "GrubFang" },
					],
				},
			],
			resources: [
				entry("Berry", { TID: "TID_RES_BERRY" }),
				entry("Coin", { TID: "TID_COIN" }),
				entry("GrubFang", { TID: "TID_RES_FANG" }),
			],
			zones: [entry("z_grub", { NPC: "Grub" })],
		},
		worlds: {
			"6": {
				campaignId: 1,
				code: 6,
				name: "Campaign 1",
				openAreas: [openArea("c01_m01_Field")],
			},
		},
	})
).entities;

const record = (key: string): DraftEntity => {
	const found = built.find((e) => e.kind === "area" && e.key === key);
	if (!found) {
		throw new Error(`no area ${key}`);
	}
	return found;
};
const bagsOf = (key: string): DailyJobBag[] | undefined =>
	(record(key).data as AreaData).dailyJobs;

describe("daily job pools", () => {
	const [pool] = bagsOf("c01_m01_Field") ?? [];

	test("a released area gets the pools of its map, by script and step", () => {
		expect(bagsOf("c01_m01_Field")).toHaveLength(1);
		expect(pool?.id).toBe("1/1");
		expect(pool?.pick).toBe(2);
	});

	test("jobs read as the journal writes them, with keys unique in the pool", () => {
		expect(pool?.jobs.map((item) => [item.key, item.text])).toEqual([
			["TID_JOB_SHARED", "Collect 20 Grub Fang"],
			["TID_JOB_SHARED-2", "Collect 5 Sun Berry"],
		]);
	});

	test("a target names the item and the released monsters that drop it", () => {
		expect(pool?.jobs[0]?.targets).toEqual([
			{
				amount: 20,
				key: "GrubFang",
				name: "Grub Fang",
				sources: [
					{
						character: "Grub",
						name: "Grub",
						ref: { key: "TID_GRUB", kind: "monster" },
					},
				],
			},
		]);
		expect(pool?.jobs[1]?.targets[0]?.sources).toEqual([]);
	});

	test("rewards are the pool's reward lines, empty rewards left out", () => {
		expect(pool?.rewards).toEqual(["2000 XP", "5 x Coin"]);
	});

	test("a map without a released area gives no pools", () => {
		expect(record("c01_m09_Hidden").released).toBe(false);
		expect(bagsOf("c01_m09_Hidden")).toBeUndefined();
	});

	test("the items the released jobs ask for are listed for their icons", () => {
		expect([...jobItemKeys(built)].sort()).toEqual(
			(pool?.jobs ?? [])
				.flatMap((item) => item.targets.map((t) => t.key))
				.sort()
		);
		expect(jobItemKeys(built).has("GrubFang")).toBe(true);
	});

	test("the content hash covers the pools", () => {
		const field = record("c01_m01_Field");
		expect(field.contentHash).toBe(
			hashContent({
				data: field.data,
				description: field.description,
				name: field.name,
				stats: field.stats,
				variant: field.variant,
			})
		);
	});
});
