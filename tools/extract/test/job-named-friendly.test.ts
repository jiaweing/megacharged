import { describe, expect, test } from "bun:test";

import type { DailyJobTarget } from "@mocodb/game-data/daily-jobs";
import type { AreaData, CreatureData } from "@mocodb/game-data/entity";

import { buildImport } from "../src/import/build";
import {
	JOB_NAMED_HIDDEN_RULE,
	JOB_NAMED_RULE,
} from "../src/import/characters";
import { area, entry, writeExtract } from "./import-fixtures";

/*
 * The Geckorin, with the 14.4.0 rows of Sanctum Gardens: the game names the
 * hungry lizard (DragonlingNpcDeliver_Berry, a NeutralFriend whose own TID
 * is the speech line "So hungry... please... berries!") only in the daily
 * job "Feed the Geckorin <AMOUNT> <RESOURCENAME>". The hungry bird of Shrine
 * Village has the same type and speech line and no job naming it.
 */

const JOURNAL = "TID_c01_m05_quest_2_DailyJob_Spirit_1031_13_5_journal";
const GECKO_TID = "TID_DragonlingNpcDeliver_Berry_0";

const feedJob = {
	journalMsg: JOURNAL,
	objectives: [
		{ amount: 5, resource: "Cargo_Berry", takeAll: 1, type: "resource" },
	],
};

function build(options: { jobText?: string; withJob?: boolean } = {}) {
	const { jobText = "Feed the Geckorin <AMOUNT> <RESOURCENAME>" } = options;
	const withJob = options.withJob ?? true;
	return buildImport(
		writeExtract({
			english: {
				[GECKO_TID]: "So hungry... please... berries!",
				[JOURNAL]: jobText,
				TID_GARDENS: "Sanctum Gardens",
				TID_NpcHungryBirdDeliver_Berry_0: "So hungry... please... berries!",
				TID_RESOURCE_BERRY: "Berry",
			},
			maps: {
				c01_m05_w01_oa_sanctumgardens: {
					scripts: withJob
						? [
								[
									{
										dailyJobCount: 2,
										jobs: [feedJob],
										type: "questBag",
									},
								],
							]
						: [],
					zones: ["z_lizard", "z_bird", "z_berry"],
				},
			},
			tables: {
				battle_scenes: [
					area("c01_m05_w01_oa_SanctumGardens", { TID: "TID_GARDENS" }),
				],
				characters: [
					entry("Cargo_Berry", {
						CharacterType: "Neutral",
						LootProfile: "Cargo_Berry",
					}),
					entry("DragonlingNpcDeliver_Berry", {
						CharacterType: "NeutralFriend",
						GraphicsAsset: "sc3d/pf_npc_hungry_lizard",
						TID: GECKO_TID,
					}),
					entry("NpcHungryBirdDeliver_Berry", {
						CharacterType: "NeutralFriend",
						GraphicsAsset: "sc3d/pf_npc_hungry_bird",
						TID: "TID_NpcHungryBirdDeliver_Berry_0",
					}),
				],
				loot_profiles: [
					{
						name: "Cargo_Berry",
						rows: [
							{
								Guaranteed: true,
								MaxDrop: 1,
								MinDrop: 1,
								Resources: "Cargo_Berry",
							},
						],
					},
				],
				resources: [entry("Cargo_Berry", { TID: "TID_RESOURCE_BERRY" })],
				zones: [
					entry("z_lizard", { NPC: "DragonlingNpcDeliver_Berry" }),
					entry("z_bird", { NPC: "NpcHungryBirdDeliver_Berry" }),
					entry("z_berry", { NPC: "Cargo_Berry" }),
				],
			},
			worlds: {
				"5": {
					campaignId: 1,
					code: 5,
					name: "Campaign 1",
					openAreas: [
						{
							code: 1,
							height: 8,
							map: "c01_m05_w01_oa_sanctumgardens",
							scene: "c01_m05_w01_oa_SanctumGardens",
							width: 8,
							worldX: 0,
							worldY: 0,
						},
					],
				},
			},
		})
	).entities;
}

const friendlies = (entities: ReturnType<typeof build>) =>
	entities.filter((entity) => entity.kind === "friendly");

const targets = (entities: ReturnType<typeof build>): DailyJobTarget[] => {
	const gardens = entities.find(
		(e) => e.kind === "area" && e.key === "c01_m05_w01_oa_SanctumGardens"
	);
	return ((gardens?.data as AreaData | undefined)?.dailyJobs ?? []).flatMap(
		(bag) => bag.jobs.flatMap((daily) => daily.targets)
	);
};

describe("a friendly that a released daily job names", () => {
	const built = build();

	test("the Geckorin is a released friendly with the job's name for it", () => {
		const gecko = friendlies(built).find((e) => e.key === GECKO_TID);
		expect(gecko?.name).toBe("Geckorin");
		expect(gecko?.slug).toBe("geckorin");
		expect(gecko?.released).toBe(true);
		expect(gecko?.releaseRule).toBe(JOB_NAMED_RULE);
		const creature = gecko?.data as CreatureData | undefined;
		const characters = creature?.variants.map((v) => v.character);
		expect(characters).toEqual(["DragonlingNpcDeliver_Berry"]);
	});

	test("the job's berries are for the Geckorin, linked to its page", () => {
		expect(targets(built)).toEqual([
			{
				amount: 5,
				key: "Cargo_Berry",
				name: "Berry",
				recipient: {
					character: "DragonlingNpcDeliver_Berry",
					name: "Geckorin",
					ref: { key: GECKO_TID, kind: "friendly" },
				},
				sources: [],
			},
		]);
	});

	test("other NeutralFriend characters get no record", () => {
		expect(friendlies(built).map((e) => e.key)).toEqual([GECKO_TID]);
	});

	test("without the job on a released area it stays hidden, though a zone spawns it there", () => {
		const gecko = friendlies(build({ withJob: false })).find(
			(e) => e.key === GECKO_TID
		);
		expect(gecko?.name).toBe("Geckorin");
		expect(gecko?.released).toBe(false);
		expect(gecko?.releaseRule).toBe(JOB_NAMED_HIDDEN_RULE);
	});

	test("a job text that no longer names it makes no record and no link", () => {
		const entities = build({ jobText: "Feed it <AMOUNT> <RESOURCENAME>" });
		expect(friendlies(entities)).toEqual([]);
		expect(targets(entities)[0]?.recipient).toBeUndefined();
	});
});
