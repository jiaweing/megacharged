import type { ExtractedMap } from "./load";

/*
 * The quest steps inside the maps' quest scripts, as the extractor writes
 * them: every script that is an array is a list of steps (messages, waits,
 * gifts, quests). Only the fields the questline import reads are typed.
 */

export interface ScriptObjective {
	amount?: number;
	/** Region of a resource objective: centre tile x, tile y and a size of about the region's width in tiles. Some scripts add an `areaPolygon` outline; both make the quest area zone (zone-quest.ts). */
	area?: number[];
	code?: number;
	resource?: string;
	type?: string;
}

export interface ScriptReward {
	amount?: number;
	cosmetic?: string;
	encounterCode?: number;
	mount?: string;
	resource?: string;
	skill?: number;
	type?: string;
	weapon?: string;
}

export interface ScriptStep {
	activeMsg?: string;
	journalMsg?: string;
	msg?: string;
	objectives?: ScriptObjective[];
	questline?: string;
	reward?: ScriptReward;
	type?: string;
}

/** Every step of every list script of a map, in script order. */
export const scriptSteps = (map: ExtractedMap): ScriptStep[] =>
	map.scripts.flatMap((script) =>
		Array.isArray(script) ? (script as ScriptStep[]) : []
	);

/** The quest steps of a map that name a questline. */
export const questlineSteps = (map: ExtractedMap): ScriptStep[] =>
	scriptSteps(map).filter(
		(step) => step.type === "quest" && Boolean(step.questline)
	);
