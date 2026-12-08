import type { CharacterLink, EntityRef } from "@mocodb/game-data/entity";
import { displayName } from "@mocodb/game-data/text";

import type { CsvRow } from "../csv";
import { type ExtractedData, str } from "./load";

export const CHARACTERS = "csv_logic/characters";
export const ZONES = "csv_logic/zones";

const MONSTER_TYPES = new Set(["Normal", "Strong"]);
const BOSS_TYPE = "Boss";

type CreatureKind = "boss" | "event" | "monster";

interface Named {
	kind: CreatureKind;
	/** English name as the game shows it. */
	name: string;
	tid: string;
}

/** Kind, name text key and English name of one characters.csv row. */
function named(data: ExtractedData, row: CsvRow): Named | undefined {
	const eventTid = str(row.EventTID);
	const eventName = data.text(eventTid);
	if (eventTid && eventName) {
		return { kind: "event", name: eventName, tid: eventTid };
	}
	const tid = str(row.TID);
	const name = data.text(tid);
	if (!(tid && name)) {
		return;
	}
	const type = str(row.CharacterType) ?? "";
	if (type === BOSS_TYPE) {
		return { kind: "boss", name, tid };
	}
	return MONSTER_TYPES.has(type) ? { kind: "monster", name, tid } : undefined;
}

const nameId = ({ kind, name }: Named): string =>
	`${kind}|${displayName(name).toLowerCase()}`;

const keysByName = new WeakMap<ExtractedData, Map<string, string>>();

/** For every kind and English name, the first name text key in characters.csv order. */
function canonicalKeys(data: ExtractedData): Map<string, string> {
	let keys = keysByName.get(data);
	if (!keys) {
		keys = new Map();
		for (const entry of data.table(CHARACTERS).entries) {
			const found = named(data, entry.rows[0] ?? {});
			if (found && !keys.has(nameId(found))) {
				keys.set(nameId(found), found.tid);
			}
		}
		keysByName.set(data, keys);
	}
	return keys;
}

/**
 * Which entity a character belongs to. The game shows the variants of one
 * monster (small, ranged, hard, elite, tutorial...) under one name, some
 * through several name text keys with the same text, so characters of one
 * kind with the same English name are one entity. Its key is the first of
 * those text keys in characters.csv order.
 */
export function characterGroup(
	data: ExtractedData,
	character: string | undefined
): EntityRef | undefined {
	const row = data.table(CHARACTERS).row(character);
	const found = row ? named(data, row) : undefined;
	if (!found) {
		return;
	}
	return {
		key: canonicalKeys(data).get(nameId(found)) ?? found.tid,
		kind: found.kind,
	};
}

/** Character spawned by a zone row of zones.csv. */
export const zoneCharacter = (
	data: ExtractedData,
	zone: string
): string | undefined => str(data.table(ZONES).row(zone)?.NPC);

/**
 * A character that another table names (a random event, a quest's monster
 * condition, a chat character), with its English name: the map event name
 * first, then its own. It links its record only when the build has one;
 * `records` holds the "kind:key" of the build's monster, boss and event
 * records.
 */
export function characterLink(
	data: ExtractedData,
	character: string,
	records: Set<string>
): CharacterLink {
	const row = data.table(CHARACTERS).row(character);
	const text = data.text(row?.EventTID) ?? data.text(row?.TID);
	const group = characterGroup(data, character);
	const link: CharacterLink = { character };
	if (text) {
		link.name = displayName(text);
	}
	if (group && records.has(`${group.kind}:${group.key}`)) {
		link.ref = group;
	}
	return link;
}
