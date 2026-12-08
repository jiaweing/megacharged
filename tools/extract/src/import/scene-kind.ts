import type { SceneKind } from "@mocodb/game-data/kinds";

import type { CsvRow } from "../csv";
import { str } from "./load";

const AREA_SCENE_TYPES = new Set(["OpenWorld"]);
const BATTLE_SCENE_TYPES = new Set(["Dungeon", "Arena"]);
/** The WorldType that the game names "MO.CO DOJO" (TID_WORLD_MOCOGYM). */
export const DOJO_WORLD_TYPE = "MocoGym";
/** The word DOJO in a row name, as in W00_DG_DOJO_ZAPPER1 or SOLO_DOJO_01_DIFFICULTY1. */
const DOJO_NAME_WORD = /(^|_)DOJO(_|$)/i;

/**
 * Which scene kind one battle_scenes.csv row is, or undefined for the scenes
 * the database does not list (home, PvP).
 *
 * - OpenWorld scenes are areas.
 * - A Dungeon or Arena scene is a dojo when its WorldType is MocoGym or its
 *   row name has the word DOJO. The game itself names the MocoGym world type
 *   "MO.CO DOJO" (TID_WORLD_MOCOGYM), calls its solo scenes the Dojo
 *   (TID_QUEST_DUNGEON_TARGET_SOLO "mo.co Dojo") and its main quests
 *   CH2_Dojo1 to CH2_Dojo4 send the player to MocoGym scenes such as
 *   W00_SOLO_DG07. The name rule adds the dojo rows filed under another world
 *   type: W00_DG_DOJO_SPIN0_* (Cat) and SOLO_DOJO_01_* and SOLO_DOJO_02_*
 *   (Beetle, Cat), which the game names "Solo Dojo 1 - 1 Minute" and so on.
 * - Every other Dungeon or Arena scene is a rift.
 *
 * The kind only sorts records; the release gate is the same for all three.
 */
export function sceneKind(name: string, row: CsvRow): SceneKind | undefined {
	const sceneType = str(row.SceneType) ?? "";
	if (AREA_SCENE_TYPES.has(sceneType)) {
		return "area";
	}
	if (!BATTLE_SCENE_TYPES.has(sceneType)) {
		return;
	}
	const dojo =
		str(row.WorldType) === DOJO_WORLD_TYPE || DOJO_NAME_WORD.test(name);
	return dojo ? "dojo" : "rift";
}
