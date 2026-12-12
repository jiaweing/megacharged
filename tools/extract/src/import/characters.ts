import type { CharacterLink, EntityRef } from "@mocodb/game-data/entity";
import { displayName } from "@mocodb/game-data/text";

import type { CsvRow } from "../csv";
import { type ExtractedData, str } from "./load";

export const CHARACTERS = "csv_logic/characters";
export const ZONES = "csv_logic/zones";

const MONSTER_TYPES = new Set(["Normal", "Strong"]);
const BOSS_TYPE = "Boss";
/**
 * Character types of the game's friendlies (TID_BESTIARY_FRIENDLY_GROUP_HEADER):
 * spirits, researchers, cats and the other characters a player escorts,
 * protects, rescues or fights beside. They drop materials (a Plump Spirit
 * drops the Soldier Mask). NeutralFriend is left out: its rows are props and
 * speech lines ("So hungry... please... berries!"), not characters.
 */
export const FRIENDLY_TYPES = new Set([
	"Escort",
	"HealUpNpc",
	"PrisonerNpc",
	"Protect",
	"ProtectAntenna",
	"ProtectAntennaInstant",
	"ProtectStationary",
	"RunningNpc",
	"Soldier",
]);

type CreatureKind = "boss" | "event" | "friendly" | "monster";

interface Named {
	kind: CreatureKind;
	/** English name as the game shows it. */
	name: string;
	tid: string;
}

/** Kind, name text key and English name of a characters.csv row by its own name (TID). */
function ownNamed(data: ExtractedData, row: CsvRow): Named | undefined {
	const tid = str(row.TID);
	const name = data.text(tid);
	if (!(tid && name)) {
		return;
	}
	const type = str(row.CharacterType) ?? "";
	if (type === BOSS_TYPE) {
		return { kind: "boss", name, tid };
	}
	if (MONSTER_TYPES.has(type)) {
		return { kind: "monster", name, tid };
	}
	return FRIENDLY_TYPES.has(type) ? { kind: "friendly", name, tid } : undefined;
}

const sameName = (a: string, b: string): boolean =>
	displayName(a).toLowerCase() === displayName(b).toLowerCase();

/**
 * Kind, name text key and English name of one characters.csv row: its map
 * event (EventTID) when it starts one, else its own name. A friendly whose
 * event has its own name (ne.co) is one record, the friendly.
 */
function named(data: ExtractedData, row: CsvRow): Named | undefined {
	const own = ownNamed(data, row);
	const eventTid = str(row.EventTID);
	const eventName = data.text(eventTid);
	if (eventTid && eventName) {
		return own?.kind === "friendly" && sameName(own.name, eventName)
			? own
			: { kind: "event", name: eventName, tid: eventTid };
	}
	return own;
}

const nameId = ({ kind, name }: Named): string =>
	`${kind}|${displayName(name).toLowerCase()}`;

const keysByName = new WeakMap<ExtractedData, Map<string, string>>();

/**
 * For every kind and English name, the first name text key in characters.csv
 * order. Friendlies count by their own name also where they start an event.
 */
function canonicalKeys(data: ExtractedData): Map<string, string> {
	let keys = keysByName.get(data);
	if (!keys) {
		keys = new Map();
		for (const entry of data.table(CHARACTERS).entries) {
			const row = entry.rows[0] ?? {};
			for (const found of [named(data, row), ownNamed(data, row)]) {
				if (found && !keys.has(nameId(found))) {
					keys.set(nameId(found), found.tid);
				}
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

/**
 * The friendly a character is by its own name, when its map group is an
 * event: the spirits of "Spirit Frenzy!" and the researchers of "Heavy
 * Research" are friendlies too, with a record of their own.
 */
export function friendlyGroup(
	data: ExtractedData,
	character: string | undefined
): EntityRef | undefined {
	const row = data.table(CHARACTERS).row(character);
	const own = row ? ownNamed(data, row) : undefined;
	if (own?.kind !== "friendly") {
		return;
	}
	return {
		key: canonicalKeys(data).get(nameId(own)) ?? own.tid,
		kind: "friendly",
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
 * `records` holds the "kind:key" of the build's monster, boss, event and
 * friendly records; an event with no record links its friendly.
 */
export function characterLink(
	data: ExtractedData,
	character: string,
	records: Set<string>
): CharacterLink {
	const row = data.table(CHARACTERS).row(character);
	const text = data.text(row?.EventTID) ?? data.text(row?.TID);
	const link: CharacterLink = { character };
	if (text) {
		link.name = displayName(text);
	}
	const ref = [
		characterGroup(data, character),
		friendlyGroup(data, character),
	].find((group) => group && records.has(`${group.kind}:${group.key}`));
	if (ref) {
		link.ref = ref;
	}
	return link;
}
