import type { EntityRef } from "@mocodb/game-data/entity";

import { type ExtractedData, str } from "./load";

export const CHARACTERS = "csv_logic/characters";
export const ZONES = "csv_logic/zones";

const MONSTER_TYPES = new Set(["Normal", "Strong"]);
const BOSS_TYPE = "Boss";

/**
 * Which entity a character belongs to. Variants of one monster (Hard, Elite,
 * Open...) share their name text, so the name TID is the entity key.
 */
export function characterGroup(
	data: ExtractedData,
	character: string | undefined
): EntityRef | undefined {
	const row = data.table(CHARACTERS).row(character);
	if (!row) {
		return;
	}
	const eventTid = str(row.EventTID);
	if (eventTid && data.text(eventTid)) {
		return { key: eventTid, kind: "event" };
	}
	const tid = str(row.TID);
	if (!(tid && data.text(tid))) {
		return;
	}
	const type = str(row.CharacterType) ?? "";
	if (type === BOSS_TYPE) {
		return { key: tid, kind: "boss" };
	}
	return MONSTER_TYPES.has(type) ? { key: tid, kind: "monster" } : undefined;
}

/** Character spawned by a zone row of zones.csv. */
export const zoneCharacter = (
	data: ExtractedData,
	zone: string
): string | undefined => str(data.table(ZONES).row(zone)?.NPC);
