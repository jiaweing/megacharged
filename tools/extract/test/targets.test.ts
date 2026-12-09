import { describe, expect, test } from "bun:test";

import type { RiftData } from "@mocodb/game-data/entity";

import { buildImport } from "../src/import/build";
import type { DraftEntity } from "../src/import/entity-factory";
import { area, entry, rift, writeExtract } from "./import-fixtures";

/*
 * Score and time goals of rifts and dojos (src/import/targets.ts). A made-up
 * game: one score hunt rift, two dojos of one weapon's mastery event and the
 * achievements that set their time goals.
 */

/** A row of a table at a fixed index, as a game id points at it. */
const at = <T extends { rows: Record<string, unknown>[] }>(
	index: number,
	item: T
): T => ({
	...item,
	rows: item.rows.map((row) => ({ ...row, _instanceId: index })),
});

const masteryEvent = (battleKit: string, maps: string[]) => ({
	name: "MASTERY - WEAPON DOJO - S1 - HAMMER",
	parameters: {
		battleKit,
		dungeons: maps.map((map, index) => ({ __id: index, map })),
		nameTid: "TID_HAMMER",
	},
	type: "DUNGEON_PACK_EVENT",
});

const english = {
	TID_FIELD: "Field",
	TID_HAMMER: "HEAD BANGER",
	TID_HUNT: "Score Square",
	TID_JUMP: "Jump Ring",
	TID_SPIN: "Spin Ring",
	TID_ZAPPER: "ZAPSICLE",
};

const tables = {
	achievements: [
		entry("MasteryHammerDojo1_1", {
			BattleKitCondition: "Hammer",
			TaskType: 30,
		}),
		entry("MasteryHammerDojo1_3", {
			BattleKitCondition: "Hammer",
			OrderNumber: 2,
			TargetTime: 25,
		}),
		entry("MasteryHammerDojo1_2", {
			BattleKitCondition: "Hammer",
			OrderNumber: 1,
			TargetTime: 60,
		}),
		entry("MasteryHammerDojo2_2", {
			BattleKitCondition: "Hammer",
			OrderNumber: 11,
			TargetTime: 110,
		}),
		entry("MasteryZapperDojo1_2", {
			BattleKitCondition: "Zapper",
			OrderNumber: 1,
			TargetTime: 70,
		}),
	],
	battle_kits: [
		entry("Zapper", { TID: "TID_ZAPPER" }),
		at(1, entry("Hammer", { TID: "TID_HAMMER" })),
	],
	battle_scenes: [
		area("W01_FIELD", { ScoreTreshold1: 100, TID: "TID_FIELD" }),
		at(
			1,
			rift("W01_SH_SQUARE", {
				GameMode: "ScoreHunt",
				ScoreTreshold1: 500,
				ScoreTreshold2: 700,
				ScoreTreshold3: 900,
				ScoreTreshold4: 0,
				TID: "TID_HUNT",
			})
		),
		at(
			2,
			rift("W00_DG_DOJO_HAMMER0", {
				TID: "TID_JUMP",
				TimeInSeconds: 120,
				WorldType: "MocoGym",
			})
		),
		at(
			3,
			rift("W00_DG_DOJO_HAMMER1", {
				TID: "TID_SPIN",
				TimeInSeconds: 120,
				WorldType: "MocoGym",
			})
		),
	],
};

const byKey = (entities: DraftEntity[], key: string): DraftEntity => {
	const found = entities.find((entity) => entity.key === key);
	if (!found) {
		throw new Error(`no record ${key}`);
	}
	return found;
};

const targetsOf = (entities: DraftEntity[], key: string) =>
	(byKey(entities, key).data as RiftData).targets;

describe("targets", () => {
	const { entities } = buildImport(
		writeExtract({
			english,
			events: {
				"1474_MASTERY___WEAPON_DOJO___S1___HEAD_BANGER": masteryEvent(
					"6700001",
					["10900002", "10900003"]
				),
				/* Not a battle kit id: its dungeons get no goals. */
				"event-2289-TEST": masteryEvent("10900001", ["10900001"]),
			},
			tables,
		})
	);

	test("a score hunt keeps ScoreTreshold1 to 5, goal by goal, without empty cells", () => {
		expect(targetsOf(entities, "W01_SH_SQUARE")).toEqual([
			{
				goal: 1,
				measure: "score",
				source: "battle_scenes.ScoreTreshold1",
				value: 500,
			},
			{
				goal: 2,
				measure: "score",
				source: "battle_scenes.ScoreTreshold2",
				value: 700,
			},
			{
				goal: 3,
				measure: "score",
				source: "battle_scenes.ScoreTreshold3",
				value: 900,
			},
		]);
	});

	test("a dojo of a mastery event gets its achievements' TargetTime, in OrderNumber order, with the weapon", () => {
		expect(targetsOf(entities, "W00_DG_DOJO_HAMMER0")).toEqual([
			{
				goal: 1,
				measure: "time",
				source: "achievements.TargetTime",
				value: 60,
				weapon: "Head Banger",
			},
			{
				goal: 2,
				measure: "time",
				source: "achievements.TargetTime",
				value: 25,
				weapon: "Head Banger",
			},
		]);
		expect(targetsOf(entities, "W00_DG_DOJO_HAMMER1")).toEqual([
			{
				goal: 1,
				measure: "time",
				source: "achievements.TargetTime",
				value: 110,
				weapon: "Head Banger",
			},
		]);
	});

	test("areas never carry targets, and a kit without a mastery event gives none", () => {
		expect(targetsOf(entities, "W01_FIELD")).toBeUndefined();
		expect(
			entities.some((entity) =>
				(entity.data as RiftData).targets?.some((target) => target.value === 70)
			)
		).toBe(false);
	});
});

describe("targets without events or achievements", () => {
	test("older data without the tables imports with score goals only", () => {
		const { entities } = buildImport(
			writeExtract({
				english,
				tables: { battle_scenes: tables.battle_scenes },
			})
		);
		expect(targetsOf(entities, "W01_SH_SQUARE")?.length).toBe(3);
		expect(targetsOf(entities, "W00_DG_DOJO_HAMMER0")).toBeUndefined();
	});

	test("a goal on a hidden scene stays with its hidden record", () => {
		const { entities } = buildImport(
			writeExtract({
				english,
				tables: {
					battle_scenes: [
						rift("W01_SH_TEST", {
							Disabled: true,
							ScoreTreshold1: 300,
							TID: "TID_HUNT",
						}),
					],
				},
			})
		);
		const hidden = byKey(entities, "W01_SH_TEST");
		expect(hidden.released).toBe(false);
		expect((hidden.data as RiftData).targets?.[0]?.value).toBe(300);
	});
});
