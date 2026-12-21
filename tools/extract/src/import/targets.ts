import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { isNotLiveKey, NOT_LIVE_NAME } from "@mocodb/game-data/release";
import type { Target } from "@mocodb/game-data/targets";
import { displayName } from "@mocodb/game-data/text";

import type { CsvRow, TableEntry } from "../csv";
import { GEAR } from "./creatures";
import { defined } from "./entity-factory";
import { BATTLE_KITS, kitAccess } from "./kits";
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
 * Nothing is computed: every value is the number in that column. The weapon
 * a time goal names passes a release gate of its own (kitName).
 */

export const ACHIEVEMENTS = "csv_logic/achievements";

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

/** Row names of the game's temporary kits (TempKit_Fisherman, Tempkit_Rocket). */
const TEMP_KIT = /^temp/i;

/** The language code of the English text in an event's own name lists. */
const ENGLISH = "EN";

/** One event file as the extractor copies it (only the fields read here). */
interface EventFile {
	parameters?: {
		battleKit?: unknown;
		dungeons?: {
			map?: unknown;
			nameTxt?: { LanguageCode?: unknown; Text?: unknown }[];
		}[];
	};
}

/** One dojo of a weapon mastery event, by the battle_scenes row it plays. */
export interface MasteryDojo {
	/** The battle kit's row name (battle_kits), as the achievements name it. */
	kit: string;
	/** The English name the event gives this dojo ("BASIC", "EXPERT"). */
	level?: string;
	/** N of Mastery<kit>Dojo<N>: the dojo's place in the event, from 1. */
	number: number;
	/** The kit's English name when the kit passes the release gate (kitName). */
	weapon?: string;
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

/**
 * The English name of a battle kit, or undefined when the database may not
 * name it. A kit counts as released when players can unlock it (kits.ts:
 * a Weaponsmith level or battle_kit_levels rows), it has an English name
 * without a test marker, its row name has no test or prototype marker
 * (isNotLiveKey) and does not start with "Temp" (the game's TempKit_ and
 * TempMutant_ kits of single missions), it is not Disabled, and its main
 * attack (battle_kits.Weapon) is a gear.csv row for players that is not
 * Disabled.
 * The kit's own flags decide, not its attack's gear row (which has no
 * EstimatedXpLevel). The weapon records are the kits this names
 * (kit-weapons.ts), so a time goal's weapon is always one of them.
 */
export function kitName(
	data: ExtractedData,
	kit: TableEntry | undefined
): string | undefined {
	const row = kit?.rows[0];
	const english = data.text(row?.TID);
	if (
		!(kit && row && english) ||
		row.Disabled === true ||
		!kitAccess(data).canUnlock(kit.name)
	) {
		return;
	}
	if (
		isNotLiveKey(kit.name) ||
		TEMP_KIT.test(kit.name) ||
		NOT_LIVE_NAME.test(english)
	) {
		return;
	}
	const attack = data.optionalTable(GEAR).row(str(row.Weapon) ?? "");
	if (!attack || attack.Disabled === true || attack.ForPlayer !== true) {
		return;
	}
	return displayName(english);
}

/** The English text of an event dungeon's own name list. */
const englishName = (
	names: { LanguageCode?: unknown; Text?: unknown }[] | undefined
): string | undefined => {
	const text = names?.find((name) => name.LanguageCode === ENGLISH)?.Text;
	return typeof text === "string" && text !== "" ? text : undefined;
};

/**
 * The dojos of the weapon mastery events (events/*.json with a battle kit
 * id and a list of dungeons), by battle_scenes row name.
 */
export function masteryDojos(data: ExtractedData): Map<string, MasteryDojo> {
	const scenes = data.table(BATTLE_SCENES).entries;
	const kits = data.optionalTable(BATTLE_KITS).entries;
	const dojos = new Map<string, MasteryDojo>();
	for (const event of readEvents(data)) {
		const kit = rowOfId(kits, BATTLE_KIT_TABLE_ID, event.parameters?.battleKit);
		if (!kit) {
			continue;
		}
		const weapon = kitName(data, kit);
		for (const [index, dungeon] of (
			event.parameters?.dungeons ?? []
		).entries()) {
			const scene = rowOfId(scenes, BATTLE_SCENE_TABLE_ID, dungeon.map);
			if (scene && !dojos.has(scene.name)) {
				dojos.set(
					scene.name,
					defined({
						kit: kit.name,
						level: englishName(dungeon.nameTxt),
						number: index + 1,
						weapon,
					})
				);
			}
		}
	}
	return dojos;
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

/** TargetTime values of each battle kit by dojo number N, in OrderNumber order. */
function masteryGoals(data: ExtractedData): Map<string, Map<number, number[]>> {
	const rows = data
		.optionalTable(ACHIEVEMENTS)
		.entries.flatMap((entry) => entry.rows.map((row) => ({ entry, row })))
		.filter(({ row }) => num(row.TargetTime) !== undefined)
		.sort(
			(a, b) => (num(a.row.OrderNumber) ?? 0) - (num(b.row.OrderNumber) ?? 0)
		);
	const goals = new Map<string, Map<number, number[]>>();
	for (const { entry, row } of rows) {
		const kit = str(row.BattleKitCondition);
		const dojo = Number(MASTERY_DOJO_ROW.exec(entry.name)?.[1]);
		const time = num(row.TargetTime);
		if (!(kit && Number.isInteger(dojo) && time !== undefined && time > 0)) {
			continue;
		}
		const byDojo = goals.get(kit) ?? new Map<number, number[]>();
		byDojo.set(dojo, [...(byDojo.get(dojo) ?? []), time]);
		goals.set(kit, byDojo);
	}
	return goals;
}

/** Dojo time goals by battle_scenes row name, from the mastery events. */
function dojoTimeTargets(
	data: ExtractedData,
	dojos: Map<string, MasteryDojo>
): Map<string, Target[]> {
	const goals = masteryGoals(data);
	const byScene = new Map<string, Target[]>();
	for (const [scene, dojo] of dojos) {
		const times = goals.get(dojo.kit)?.get(dojo.number) ?? [];
		if (times.length > 0) {
			byScene.set(
				scene,
				times.map((value, index) =>
					defined({
						goal: index + 1,
						measure: "time" as const,
						source: "achievements.TargetTime",
						value,
						weapon: dojo.weapon,
					})
				)
			);
		}
	}
	return byScene;
}

/**
 * The targets of every battle_scenes row that has any, by row name; `dojos`
 * are the weapon mastery dojos (masteryDojos).
 */
export function sceneTargets(
	data: ExtractedData,
	dojos: Map<string, MasteryDojo>
): Map<string, Target[]> {
	const targets = dojoTimeTargets(data, dojos);
	for (const entry of data.table(BATTLE_SCENES).entries) {
		const scores = scoreTargets(entry.rows[0] ?? {});
		if (scores.length > 0) {
			targets.set(entry.name, [...scores, ...(targets.get(entry.name) ?? [])]);
		}
	}
	return targets;
}
