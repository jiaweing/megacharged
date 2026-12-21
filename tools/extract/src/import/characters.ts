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
 * speech lines ("So hungry... please... berries!"), not characters, except
 * the ones a daily job names (JOB_NAMED_FRIENDLIES: the Geckorin).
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

/** A friendly that the game names only in the text of a daily job. */
export interface JobNamedFriendly {
	/** characters.csv row. */
	character: string;
	/** The daily job's name text key (its questBag `journalMsg`). */
	job: string;
	/** The name as the job's English text writes it. */
	name: string;
}

/**
 * Friendlies of the NeutralFriend type that the game names only in a daily
 * job: the hungry lizard of Sanctum Gardens (DragonlingNpcDeliver_Berry,
 * prefab sc3d/pf_npc_hungry_lizard), whose own TID is a speech line ("So
 * hungry... please... berries!"), is the Geckorin of the job "Feed the
 * Geckorin <AMOUNT> <RESOURCENAME>" that the berries are brought to. Each
 * is a friendly only while its job's English text still holds its name, and
 * its record is released only by that job being a daily job of a released
 * area (addDailyJobs, JOB_NAMED_RULE).
 */
export const JOB_NAMED_FRIENDLIES: readonly JobNamedFriendly[] = [
	{
		character: "DragonlingNpcDeliver_Berry",
		job: "TID_c01_m05_quest_2_DailyJob_Spirit_1031_13_5_journal",
		name: "Geckorin",
	},
];

/** Release rule of a friendly that a released daily job names. */
export const JOB_NAMED_RULE = "named by a daily job of a released area";

/** Release rule of a friendly named by a daily job, until a released area has that job. */
export const JOB_NAMED_HIDDEN_RULE =
	"hidden: named only by a daily job that no released area has";

const escapeRegExp = (text: string): string =>
	text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The entry of `character` whose name its job's English text still holds. */
function jobNamedEntry(
	data: ExtractedData,
	character: string | undefined
): JobNamedFriendly | undefined {
	const entry = JOB_NAMED_FRIENDLIES.find(
		(item) => item.character === character
	);
	const text = data.text(entry?.job);
	return entry &&
		text &&
		new RegExp(`\\b${escapeRegExp(entry.name)}\\b`).test(text)
		? entry
		: undefined;
}

/** The friendly a daily job names, by the job's name text key (journalMsg). */
export function jobNamedFriendly(
	data: ExtractedData,
	job: string | undefined
): JobNamedFriendly | undefined {
	const entry = JOB_NAMED_FRIENDLIES.find((item) => item.job === job);
	return jobNamedEntry(data, entry?.character);
}

interface Named {
	kind: CreatureKind;
	/** English name as the game shows it. */
	name: string;
	tid: string;
}

/** Kind, name text key and English name of a characters.csv row by its own name (TID). */
function ownNamed(data: ExtractedData, row: CsvRow): Named | undefined {
	const tid = str(row.TID);
	const jobNamed = jobNamedEntry(data, str(row.Name));
	if (tid && jobNamed) {
		return { kind: "friendly", name: jobNamed.name, tid };
	}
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

/**
 * English name of a creature record by its group: the name a daily job gives
 * a job-named friendly (the Geckorin), else the text of its name key.
 */
export const groupName = (
	data: ExtractedData,
	ref: EntityRef
): string | undefined => jobNamedGroup(data, ref)?.name ?? data.text(ref.key);

/** The job-named friendly a creature group is (the Geckorin), if any. */
export function jobNamedGroup(
	data: ExtractedData,
	ref: EntityRef
): JobNamedFriendly | undefined {
	if (ref.kind !== "friendly") {
		return;
	}
	const characters = data.table(CHARACTERS);
	return JOB_NAMED_FRIENDLIES.find(
		(item) =>
			str(characters.row(item.character)?.TID) === ref.key &&
			jobNamedEntry(data, item.character)
	);
}

/**
 * English name of a character by its own name: the name a daily job gives a
 * job-named friendly (the Geckorin), else the text of its TID.
 */
export const ownName = (
	data: ExtractedData,
	character: string | undefined
): string | undefined =>
	jobNamedEntry(data, character)?.name ??
	data.text(data.table(CHARACTERS).row(character)?.TID);

/**
 * zones.csv columns of one creature row of a zone. The game writes the other
 * columns (spawn timer, blocking, patrol) on a zone's first row only, and its
 * later rows leave them empty: they share them.
 */
const CREATURE_ROW_COLUMNS = new Set([
	"EliteChance",
	"Level",
	"MegaEliteChance",
	"NPC",
	"NPCWeight",
]);

/** One creature a zone can spawn, with its own zones.csv row. */
export interface ZoneCreature {
	character: string;
	/**
	 * The creature's row, with the zone's shared columns of the first row
	 * where it leaves them empty.
	 */
	row: CsvRow;
}

/**
 * Every creature a zone of zones.csv can spawn, one per row with an NPC, in
 * row order. A zone of Overgrown Ruins (W01_OA2_DragonlingBossEasyTop) has
 * three rows, Juggler, Smasher and Heavy Boomer, on one spot.
 */
export function zoneCreatures(
	data: ExtractedData,
	zone: string | undefined
): ZoneCreature[] {
	const rows = data.table(ZONES).rows(zone);
	const [first] = rows;
	const creatures: ZoneCreature[] = [];
	for (const row of rows) {
		const character = str(row.NPC);
		if (!character) {
			continue;
		}
		if (row === first || !first) {
			creatures.push({ character, row });
			continue;
		}
		const merged: CsvRow = {};
		for (const [column, value] of Object.entries(first)) {
			if (!CREATURE_ROW_COLUMNS.has(column)) {
				merged[column] = value;
			}
		}
		for (const [column, value] of Object.entries(row)) {
			if (value !== "") {
				merged[column] = value;
			}
		}
		creatures.push({ character, row: merged });
	}
	return creatures;
}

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
	const text = data.text(row?.EventTID) ?? ownName(data, character);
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
