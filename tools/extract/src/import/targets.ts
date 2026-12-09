import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { Target } from "@mocodb/game-data/targets";
import { displayName } from "@mocodb/game-data/text";

import type { CsvRow, TableEntry } from "../csv";
import { defined } from "./entity-factory";
import { type ExtractedData, num, str } from "./load";
import { BATTLE_SCENES } from "./scene-release";

/**
 * The score and time goals of rifts and dojos, read from the game files
 * (tools/extract/README.md, "Targets"):
 *
 * - Score goals: battle_scenes.ScoreTreshold1 to ScoreTreshold5 (the game's
 *   own spelling), the points of each goal of a score hunt.
 * - Dojo time goals: achievements.TargetTime of the weapon mastery rows
 *   (Mastery<kit>Dojo<N>_<M>, BattleKitCondition = the battle kit). The
 *   dojo they are about is the N-th dungeon of that kit's "MASTERY - WEAPON
 *   DOJO" event (events/<file>.json, parameters.battleKit and
 *   parameters.dungeons[N - 1].map).
 *
 * Nothing is computed: every value is the number in that column.
 */

export const ACHIEVEMENTS = "csv_logic/achievements";
export const BATTLE_KITS = "csv_logic/battle_kits";

const SCORE_COLUMNS = [1, 2, 3, 4, 5].map((goal) => ({
	column: `ScoreTreshold${goal}`,
	goal,
}));

/**
 * A game id is the table's number times 100000 plus the row's index
 * (`_instanceId`): 6700002 is row 2 of battle_kits, 10900357 row 357 of
 * battle_scenes.
 */
const GAME_ID_ROWS = 100_000;
const BATTLE_KIT_TABLE_ID = 67;
const BATTLE_SCENE_TABLE_ID = 109;

/** Mastery<kit>Dojo<N>_<M>: N is the dojo of the kit's event, from 1. */
const MASTERY_DOJO_ROW = /^Mastery.+Dojo(\d+)_\d+$/;

/** One event file as the extractor copies it (only the fields read here). */
interface EventFile {
	parameters?: {
		battleKit?: unknown;
		dungeons?: { map?: unknown }[];
	};
}

/** The row a game id points at in a table of that id, if it is one. */
function rowOfId(
	entries: TableEntry[],
	tableId: number,
	value: unknown
): TableEntry | undefined {
	const id = Number(value);
	if (!Number.isInteger(id) || Math.floor(id / GAME_ID_ROWS) !== tableId) {
		return;
	}
	const index = id % GAME_ID_ROWS;
	const entry = entries[index];
	/* The first row has no _instanceId in the extracted tables; every other row has its index. */
	const instance = num(entry?.rows[0]?._instanceId) ?? 0;
	return instance === index ? entry : undefined;
}

function readEvents(data: ExtractedData): EventFile[] {
	/* Data written before the extractor copied events has no list. */
	const names: unknown = data.manifest.events;
	return (Array.isArray(names) ? (names as string[]) : []).flatMap((name) => {
		const path = join(data.dir, "events", `${name}.json`);
		return existsSync(path)
			? [JSON.parse(readFileSync(path, "utf8")) as EventFile]
			: [];
	});
}

/** Score goals of one battle_scenes row, goal 1 first. */
export function scoreTargets(row: CsvRow): Target[] {
	return SCORE_COLUMNS.flatMap(({ column, goal }) => {
		const value = num(row[column]);
		return value !== undefined && value > 0
			? [
					{
						goal,
						measure: "score" as const,
						source: `battle_scenes.${column}`,
						value,
					},
				]
			: [];
	});
}

interface KitGoals {
	/** TargetTime values by dojo number N, in OrderNumber order. */
	byDojo: Map<number, number[]>;
	weapon?: string;
}

/** The weapon mastery time goals of each battle kit, by kit name. */
function masteryGoals(data: ExtractedData): Map<string, KitGoals> {
	const rows = data
		.optionalTable(ACHIEVEMENTS)
		.entries.flatMap((entry) => entry.rows.map((row) => ({ entry, row })))
		.filter(({ row }) => num(row.TargetTime) !== undefined)
		.sort(
			(a, b) => (num(a.row.OrderNumber) ?? 0) - (num(b.row.OrderNumber) ?? 0)
		);
	const kits = data.optionalTable(BATTLE_KITS);
	const goals = new Map<string, KitGoals>();
	for (const { entry, row } of rows) {
		const kit = str(row.BattleKitCondition);
		const dojo = Number(MASTERY_DOJO_ROW.exec(entry.name)?.[1]);
		const time = num(row.TargetTime);
		if (!(kit && Number.isInteger(dojo) && time !== undefined && time > 0)) {
			continue;
		}
		let found = goals.get(kit);
		if (!found) {
			const name = data.text(kits.row(kit)?.TID);
			found = {
				byDojo: new Map(),
				weapon: name ? displayName(name) : undefined,
			};
			goals.set(kit, found);
		}
		found.byDojo.set(dojo, [...(found.byDojo.get(dojo) ?? []), time]);
	}
	return goals;
}

/** Dojo time goals by battle_scenes row name, from the mastery events. */
function dojoTimeTargets(data: ExtractedData): Map<string, Target[]> {
	const goals = masteryGoals(data);
	const scenes = data.table(BATTLE_SCENES).entries;
	const kits = data.optionalTable(BATTLE_KITS).entries;
	const byScene = new Map<string, Target[]>();
	for (const event of readEvents(data)) {
		const kit = rowOfId(kits, BATTLE_KIT_TABLE_ID, event.parameters?.battleKit);
		const kitGoals = kit ? goals.get(kit.name) : undefined;
		if (!kitGoals) {
			continue;
		}
		for (const [index, dungeon] of (
			event.parameters?.dungeons ?? []
		).entries()) {
			const scene = rowOfId(scenes, BATTLE_SCENE_TABLE_ID, dungeon.map);
			const times = kitGoals.byDojo.get(index + 1);
			if (!(scene && times)) {
				continue;
			}
			const list = byScene.get(scene.name) ?? [];
			for (const value of times) {
				list.push(
					defined({
						goal: list.length + 1,
						measure: "time" as const,
						source: "achievements.TargetTime",
						value,
						weapon: kitGoals.weapon,
					})
				);
			}
			byScene.set(scene.name, list);
		}
	}
	return byScene;
}

/** The targets of every battle_scenes row that has any, by row name. */
export function sceneTargets(data: ExtractedData): Map<string, Target[]> {
	const targets = dojoTimeTargets(data);
	for (const entry of data.table(BATTLE_SCENES).entries) {
		const scores = scoreTargets(entry.rows[0] ?? {});
		if (scores.length > 0) {
			targets.set(entry.name, [...scores, ...(targets.get(entry.name) ?? [])]);
		}
	}
	return targets;
}
