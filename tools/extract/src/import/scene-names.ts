import { displayName } from "@mocodb/game-data/text";

import type { CsvRow } from "../csv";
import { type ExtractedData, str } from "./load";
import type { MasteryDojo } from "./targets";

/**
 * The English name of an area, rift or dojo row of battle_scenes. Most rows
 * name themselves (battle_scenes.TID). Two kinds of row carry a TID that is
 * not a name, and take the game's own name from elsewhere in the data:
 *
 * - A row whose TID is the objective line the game shows during the run
 *   (objectives.InfoTID, "Collect resources from the scavengers that carry
 *   them!") takes the name of its map: TID_<map file name>, the key the game
 *   names its maps with ("JUNGLE LOST TEMPLE" for w01_oa08_jungle_lost_temple).
 *   A mode's copy of a map (w01_oa08_jungle_lost_temple_collect) has no key of
 *   its own and takes the name of the map whose file name it extends.
 * - A weapon mastery dojo still under its working name ("FLAMER DOJO 0", the
 *   developers' kit name and dojo number) takes the names its mastery event
 *   shows players: the weapon ("PYRO", battle_kits.TID, release gated) and the
 *   dungeon's own name in the event ("BASIC"), so "Pyro Basic".
 */

export const OBJECTIVES = "csv_logic/objectives";

/** "<kit> DOJO <n>": the developers' working name of a dojo. */
const DOJO_WORKING_NAME = /\bdojo\s*\d+$/i;
const TID_PREFIX = "TID_";
const MAP_NAME_PARTS = "_";

/** Every TID that is the objective line of an objectives.csv row. */
export function objectiveLines(data: ExtractedData): Set<string> {
	const lines = new Set<string>();
	for (const entry of data.optionalTable(OBJECTIVES).entries) {
		for (const row of entry.rows) {
			const tid = str(row.InfoTID);
			if (tid) {
				lines.add(tid);
			}
		}
	}
	return lines;
}

/**
 * The English name of a map: TID_<map file name>, or the name of the longest
 * map in the data whose file name this one extends at a "_".
 */
export function mapName(
	data: ExtractedData,
	map: string | undefined
): string | undefined {
	const parts = map?.split(MAP_NAME_PARTS) ?? [];
	for (let size = parts.length; size > 0; size -= 1) {
		const name = parts.slice(0, size).join(MAP_NAME_PARTS);
		const isMap = size === parts.length || data.map(name) !== undefined;
		const english = isMap
			? data.text(`${TID_PREFIX}${name.toUpperCase()}`)
			: undefined;
		if (english) {
			return english;
		}
	}
}

/** The name a mastery event shows for a dojo: weapon and dungeon name. */
const masteryName = (dojo: MasteryDojo | undefined): string | undefined =>
	dojo?.weapon && dojo.level
		? `${dojo.weapon} ${displayName(dojo.level)}`
		: undefined;

/** What one buildAreas run knows for naming scenes. */
export interface SceneNaming {
	data: ExtractedData;
	/** Weapon mastery dojos by battle_scenes row name (masteryDojos). */
	dojos: Map<string, MasteryDojo>;
	/** TIDs that are objective lines (objectiveLines). */
	objectives: Set<string>;
}

/** The display name of one battle_scenes row (see the comment at the top). */
export function sceneName(
	{ data, dojos, objectives }: SceneNaming,
	key: string,
	row: CsvRow,
	map: string | undefined
): string {
	const tid = str(row.TID);
	const own = data.text(tid);
	if (own && tid && objectives.has(tid)) {
		const name = mapName(data, map);
		if (name) {
			return displayName(name);
		}
	}
	if (own && DOJO_WORKING_NAME.test(own.trim())) {
		const name = masteryName(dojos.get(key));
		if (name) {
			return name;
		}
	}
	return displayName(own ?? key);
}
