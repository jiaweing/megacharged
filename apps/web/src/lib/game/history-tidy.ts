import type { HistoryEntry } from "@mocodb/game-data/api";
import {
	type FieldChange,
	type PathSegment,
	pathSegments,
} from "@mocodb/game-data/field-diff";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { STAT_RULES } from "@mocodb/game-data/stats/registry";
import type { KeptRule, StatRule } from "@mocodb/game-data/stats/rule";

import { entityHref } from "@/lib/kind-style";
import { spaceWords } from "@/lib/variants";

import {
	type LinkedRefs,
	type ShownChange,
	type ShownValue,
	showChange,
} from "./history";

/**
 * The field changes of a version as a player reads them, for a record's
 * version history and the patch pages. The API sends every field that
 * differs, internal ones included; this keeps what a player can see in the
 * game, in the words and units of the record pages:
 *
 * - stats read through the stat registry (permille as a percent, the page's
 *   label), and a column the pages never show is left out;
 * - links to other records, map geometry, spawn zone ids, variant rows and
 *   other bookkeeping are left out;
 * - spawns read by place ("Now spawns in Castle Walls"), not by zone id;
 * - a gear stat that changed at every level shows once, at level 1;
 * - a name or text that only changed its capitals or markup is no change.
 */

type Plain = Record<string, unknown>;

const isPlain = (value: unknown): value is Plain =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

/** Letters and digits only, lower case: "Health buff permille" and "HealthBuffPermille" meet. */
const squash = (text: string): string =>
	text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** "â€™" and friends, UTF-8 read as Windows-1252 in older game texts. */
const MOJIBAKE: [RegExp, string][] = [
	[/â€™/g, "’"],
	[/â€˜/g, "‘"],
	[/â€œ/g, "“"],
	[/â€\u009D|â€�/g, "”"],
	[/â€"/g, "—"],
	[/â€¦/g, "…"],
	/* An apostrophe lost in an import: "Summoner�s Apprentice". */
	[/(\p{L})�(\p{L})/gu, "$1’$2"],
];

/** Text as the game shows it: mojibake repaired, markup tags taken out. */
export function cleanText(text: string): string {
	let out = text;
	for (const [pattern, fix] of MOJIBAKE) {
		out = out.replace(pattern, fix);
	}
	/* Until nothing changes, so a tag rebuilt by taking one out goes too. */
	let previous: string;
	do {
		previous = out;
		out = out.replace(/<[^>]*>/g, "");
	} while (out !== previous);
	return out.trim();
}

/** Same words, maybe in other capitals, spacing or markup. */
const sameWords = (a: unknown, b: unknown): boolean =>
	typeof a === "string" &&
	typeof b === "string" &&
	squash(cleanText(a)) === squash(cleanText(b));

const columnOf = (source: string): string =>
	source.slice(source.indexOf(".") + 1);

/** Every name a stat had in the data over the versions, squashed. */
function namesOf(rule: StatRule): string[] {
	const column = columnOf(rule.source);
	const names = [squash(column)];
	if (rule.source.startsWith("skills.")) {
		/* Older imports named a creature's skill columns "Weapon damage". */
		names.push(squash(`weapon${column}`));
	}
	if (rule.keep) {
		names.push(squash(rule.label));
	}
	return names;
}

const RULES_BY_NAME = new Map<string, StatRule[]>();
for (const rule of STAT_RULES) {
	for (const name of namesOf(rule)) {
		RULES_BY_NAME.set(name, [...(RULES_BY_NAME.get(name) ?? []), rule]);
	}
}

type StatPick =
	| { rule: KeptRule; show: true }
	| { show: false }
	| { show: "unknown" };

/**
 * The registry rule of a stat label for a record type: shown with its rule,
 * left out (dropped, or a column of another record type), or unknown.
 */
function pickStat(kind: EntityKind, label: string, level: boolean): StatPick {
	const rules = RULES_BY_NAME.get(squash(label));
	if (!rules) {
		return { show: "unknown" };
	}
	const own = rules.find((rule) => rule.kinds.includes(kind));
	if (!own?.keep || own.fromData || (level && own.wholeItem)) {
		return { show: false };
	}
	return { rule: own, show: true };
}

/** One side of a stat change in the page's words, or absent. */
function statSide(rule: KeptRule, value: unknown): ShownValue | undefined {
	if (value === undefined || value === null || isPlain(value)) {
		return;
	}
	if (Array.isArray(value)) {
		return;
	}
	const stat = value as string | number | boolean;
	if (rule.shows && !rule.shows(stat)) {
		return;
	}
	return { text: rule.format(stat) };
}

/** Name of a released record by "kind:key", linked; undefined when it is not released. */
function released(id: string, linked: LinkedRefs): ShownValue | undefined {
	const ref = linked[id];
	if (!ref) {
		return;
	}
	return {
		href: entityHref(ref.kind, ref.slug),
		text: ref.variant ? `${ref.name} (${ref.variant})` : ref.name,
	};
}

/** Places with a map of their own; a world's map is its areas'. */
const PLACE_KINDS: readonly EntityKind[] = ["area", "rift", "dojo"];
const CREATURE_KINDS: readonly EntityKind[] = [
	"monster",
	"boss",
	"event",
	"friendly",
];
const GEAR_KINDS: readonly EntityKind[] = [
	"weapon",
	"gadget",
	"passive",
	"upgradeCore",
];

/** Fields inside `data` that are bookkeeping, or repeat a stat the record shows. */
const HIDDEN_DATA = new Set([
	"droppedBy",
	"drops",
	"dungeonSet",
	"estimatedXpLevelReg",
	"gameMode",
	"gearScore",
	"paragonSeason",
	"playerCount",
	"scene",
	"timeInSeconds",
	"variants",
	"variation",
	"worldType",
	"xpLevelReg",
]);

/** Lists of records inside `data`, and the words of a row that adds or drops one. */
const RECORD_LISTS = {
	areas: { added: "New place", removed: "Place taken out" },
	bosses: { added: "New boss", removed: "Boss taken out" },
	landmarks: { added: "New landmark", removed: "Landmark taken out" },
	monsters: { added: "New monster", removed: "Monster taken out" },
	mutations: { added: "New mutation", removed: "Mutation taken out" },
} as const;

/** Who an enemy modifier is about, and what it changes. */
const MODIFIER_WHO: Record<string, string> = {
	boss: "Boss",
	large: "Large monster",
	small: "Small monster",
};
const MODIFIER_WHAT: Record<string, string> = {
	damageAndHealingIncreasePercent: "damage and healing bonus",
	healthIncreasePercent: "health bonus",
};

const signedPercent = (value: unknown): ShownValue | undefined =>
	typeof value === "number"
		? { text: `${value > 0 ? "+" : ""}${number.format(value)}%` }
		: undefined;

const fieldName = (segment: PathSegment | undefined): string | undefined =>
	segment?.kind === "field" ? segment.name : undefined;

const itemId = (segment: PathSegment | undefined): string | undefined =>
	segment?.kind === "item" ? segment.id : undefined;

const placementsOf = (value: unknown): number =>
	isPlain(value) && typeof value.placements === "number" ? value.placements : 0;

/** What one version changed in one record, for a player. */
export interface TidyChanges {
	/** One line on what changed beyond the rows, or nothing. */
	note?: string;
	rows: ShownChange[];
}

interface Tally {
	/** Per stat label: the first level's row and how many more levels changed. */
	levelStats: Map<string, { more: number; row: ShownChange }>;
	levelsAdded: number;
	levelsRemoved: number;
	linesAdded: number;
	linesRemoved: number;
	mapChanged: boolean;
	refsAdded: Set<string>;
	refsRemoved: Set<string>;
	/** Per place: the change in spawn spots there. */
	spawns: Map<string, number>;
}

const newTally = (): Tally => ({
	levelStats: new Map(),
	levelsAdded: 0,
	levelsRemoved: 0,
	linesAdded: 0,
	linesRemoved: 0,
	mapChanged: false,
	refsAdded: new Set(),
	refsRemoved: new Set(),
	spawns: new Map(),
});

function statRow(
	change: FieldChange,
	kind: EntityKind,
	label: string,
	linked: LinkedRefs,
	level: boolean
): ShownChange | undefined {
	const pick = pickStat(kind, label, level);
	if (pick.show === false) {
		return;
	}
	if (pick.show === "unknown") {
		return showChange(change, linked);
	}
	const before = statSide(pick.rule, change.before);
	const after = statSide(pick.rule, change.after);
	if (!(before || after)) {
		return;
	}
	return { after, before, label: pick.rule.label, path: change.path };
}

/** A change inside a gear level: one row per stat, at its lowest level. */
function levelChange(
	change: FieldChange,
	kind: EntityKind,
	segments: PathSegment[],
	linked: LinkedRefs,
	tally: Tally
): void {
	const index = Number(itemId(segments[2]));
	const stat = fieldName(segments[3]);
	if (!stat) {
		if (change.before === undefined) {
			tally.levelsAdded += 1;
		} else if (change.after === undefined) {
			tally.levelsRemoved += 1;
		}
		return;
	}
	const row = statRow(change, kind, stat, linked, true);
	if (!row) {
		return;
	}
	const known = tally.levelStats.get(row.label);
	if (known) {
		known.more += 1;
		return;
	}
	tally.levelStats.set(row.label, {
		more: 0,
		row: {
			...row,
			label: Number.isNaN(index)
				? row.label
				: `${row.label}, level ${index + 1}`,
		},
	});
}

/** A spawn of a creature: counted by place, its zone id left out. */
function spawnChange(
	change: FieldChange,
	segments: PathSegment[],
	tally: Tally
): void {
	const id = itemId(segments[2]) ?? "";
	const place = (id.split("#")[0] ?? "").split("/")[0] ?? "";
	const inner = fieldName(segments[3]);
	let delta = 0;
	if (inner === "placements") {
		delta =
			(typeof change.after === "number" ? change.after : 0) -
			(typeof change.before === "number" ? change.before : 0);
	} else if (inner === undefined) {
		delta = placementsOf(change.after) - placementsOf(change.before);
	} else {
		return;
	}
	tally.spawns.set(place, (tally.spawns.get(place) ?? 0) + delta);
}

/** Both sides of a change through one formatter; no row when neither reads. */
function sidesRow(
	change: FieldChange,
	label: string,
	side: (value: unknown) => ShownValue | undefined
): ShownChange | undefined {
	const before = side(change.before);
	const after = side(change.after);
	return before || after
		? { after, before, label, path: change.path }
		: undefined;
}

/** What one data field turns into: a row, or a count in the tally. */
interface DataInput {
	change: FieldChange;
	kind: EntityKind;
	linked: LinkedRefs;
	segments: PathSegment[];
	tally: Tally;
}
type DataReader = (input: DataInput) => ShownChange | undefined;

/** A record added to or taken out of a list (a rift's monsters, a world's places). */
function listRow(
	{ change, linked, segments }: DataInput,
	words: { added: string; removed: string }
): ShownChange | undefined {
	const ref = released(itemId(segments[2]) ?? "", linked);
	if (!ref || segments.length > 3) {
		return;
	}
	if (change.before === undefined) {
		return { after: ref, label: words.added, path: change.path };
	}
	if (change.after === undefined) {
		return { before: ref, label: words.removed, path: change.path };
	}
}

function modifierRow({ change, segments }: DataInput): ShownChange | undefined {
	const who = MODIFIER_WHO[fieldName(segments[2]) ?? ""];
	const what = MODIFIER_WHAT[fieldName(segments[3]) ?? ""];
	return who && what
		? sidesRow(change, `${who} ${what}`, signedPercent)
		: undefined;
}

function stepRow({
	change,
	kind,
	segments,
	tally,
}: DataInput): ShownChange | undefined {
	if (kind !== "storyQuest") {
		return;
	}
	const inner = fieldName(segments[3]);
	if (inner === "text") {
		return textRow(change, "Chat line");
	}
	if (inner === undefined && change.before === undefined) {
		tally.linesAdded += 1;
	} else if (inner === undefined && change.after === undefined) {
		tally.linesRemoved += 1;
	}
}

const amount = (value: unknown): ShownValue | undefined =>
	typeof value === "number" ? { text: number.format(value) } : undefined;

const winWords = (value: unknown): ShownValue | undefined =>
	typeof value === "string" && value !== ""
		? { text: capitalise(spaceWords(value).toLowerCase()) }
		: undefined;

const DATA_READERS: Record<string, DataReader> = {
	areas: (input) => listRow(input, RECORD_LISTS.areas),
	bosses: (input) => listRow(input, RECORD_LISTS.bosses),
	buildCost: ({ change }) => sidesRow(change, "Chaos Energy to build", amount),
	chaosEnergy: ({ change }) => sidesRow(change, "Chaos Energy", amount),
	dungeonWinCondition: ({ change }) =>
		sidesRow(change, "Win condition", winWords),
	enemyModifiers: modifierRow,
	landmarks: (input) => listRow(input, RECORD_LISTS.landmarks),
	level: ({ change }) => sidesRow(change, "Weapon level", amount),
	levels: ({ change, kind, linked, segments, tally }) => {
		levelChange(change, kind, segments, linked, tally);
	},
	map: ({ tally }) => {
		tally.mapChanged = true;
	},
	monsters: (input) => listRow(input, RECORD_LISTS.monsters),
	mutations: (input) => listRow(input, RECORD_LISTS.mutations),
	spawns: ({ change, segments, tally }) => {
		spawnChange(change, segments, tally);
	},
	steps: stepRow,
	unlockLevel: ({ change }) => sidesRow(change, "Weaponsmith level", amount),
};

/** A change inside `data`; a row, or counted in the tally, or left out. */
function dataChange(input: DataInput): ShownChange | undefined {
	const field = fieldName(input.segments[1]) ?? "";
	if (HIDDEN_DATA.has(field)) {
		return;
	}
	const reader = DATA_READERS[field];
	return reader ? reader(input) : showChange(input.change, input.linked);
}

const capitalise = (text: string): string =>
	text.charAt(0).toUpperCase() + text.slice(1);

/** A text field with markup and repaired mojibake; no row when only those differ. */
function textRow(change: FieldChange, label: string): ShownChange | undefined {
	if (sameWords(change.before, change.after)) {
		return;
	}
	return sidesRow(change, label, (value) =>
		typeof value === "string" && cleanText(value) !== ""
			? { text: cleanText(value) }
			: undefined
	);
}

const TEXT_FIELDS: Record<string, string> = {
	description: "Description",
	name: "Name",
	variant: "Variant",
};

/** How many places a spawn change names before the rest are counted. */
const NAMED_PLACES = 3;

const counted = (count: number, one: string, many: string): string =>
	`${number.format(count)} ${count === 1 ? one : many}`;

const signed = (delta: number, one: string, many: string): string =>
	`${delta > 0 ? "+" : "\u2212"}${counted(Math.abs(delta), one, many)}`;

/** Places named one per row up to a few, then one row counting the rest. */
function placeRows(
	places: ShownValue[],
	label: string,
	side: "after" | "before",
	path: string
): ShownChange[] {
	const named = places.length > NAMED_PLACES ? NAMED_PLACES - 1 : NAMED_PLACES;
	const rows: ShownChange[] = places.slice(0, named).map((place, index) => ({
		[side]: place,
		label,
		path: `${path}:${index}`,
	}));
	const rest = places.length - named;
	if (rest > 0) {
		rows.push({
			after: { text: `${counted(rest, "more place", "more places")}` },
			label,
			path: `${path}:more`,
		});
	}
	return rows;
}

/** Where a creature spawns: new places, places it left, spot counts elsewhere. */
function spawnRows(tally: Tally, linked: LinkedRefs): ShownChange[] {
	const added: ShownValue[] = [];
	const removed: ShownValue[] = [];
	const moved: { delta: number; place: ShownValue }[] = [];
	for (const [id, delta] of tally.spawns) {
		const place = released(id, linked);
		if (!place) {
			continue;
		}
		if (tally.refsAdded.has(id)) {
			added.push(place);
		} else if (tally.refsRemoved.has(id)) {
			removed.push(place);
		} else if (delta !== 0) {
			moved.push({ delta, place });
		}
	}
	const rows = [
		...placeRows(added, "Now spawns in", "after", "spawns:added"),
		...placeRows(removed, "No longer spawns in", "before", "spawns:removed"),
	];
	if (moved.length <= NAMED_PLACES - 1) {
		for (const { delta, place } of moved) {
			rows.push({
				after: { text: signed(delta, "spot", "spots") },
				label: `Spawn spots in ${place.text}`,
				path: `spawns:moved:${place.text}`,
			});
		}
	} else {
		rows.push({
			after: { text: `In ${counted(moved.length, "place", "places")}` },
			label: "Spawn spots changed",
			path: "spawns:moved",
		});
	}
	return rows;
}

/** Rows made from the tally: spawns by place, level stats, added levels and lines. */
function tallyRows(
	tally: Tally,
	linked: LinkedRefs,
	labels: ReadonlySet<string>
): ShownChange[] {
	const rows = spawnRows(tally, linked);
	for (const [label, { more, row }] of tally.levelStats) {
		/* The item's own stat already says it; its level 1 row would repeat it. */
		if (labels.has(label)) {
			continue;
		}
		rows.push(
			more > 0
				? {
						...row,
						label: `${row.label} (and ${counted(more, "more level", "more levels")})`,
					}
				: row
		);
	}
	if (tally.levelsAdded > 0) {
		rows.push({
			after: { text: counted(tally.levelsAdded, "level", "levels") },
			label: "New levels",
			path: "levels:added",
		});
	}
	if (tally.levelsRemoved > 0) {
		rows.push({
			after: { text: counted(tally.levelsRemoved, "level", "levels") },
			label: "Levels taken out",
			path: "levels:removed",
		});
	}
	if (tally.linesAdded > 0) {
		rows.push({
			after: { text: counted(tally.linesAdded, "line", "lines") },
			label: "New chat lines",
			path: "lines:added",
		});
	}
	if (tally.linesRemoved > 0) {
		rows.push({
			after: { text: counted(tally.linesRemoved, "line", "lines") },
			label: "Chat lines taken out",
			path: "lines:removed",
		});
	}
	return rows;
}

/** One line on the changes the rows do not list. */
function noteOf(
	kind: EntityKind,
	tally: Tally,
	moreFields: number,
	hasRows: boolean
): string | undefined {
	if (PLACE_KINDS.includes(kind) && (tally.mapChanged || moreFields > 0)) {
		return hasRows
			? "Its map and spawn spots changed too."
			: "Its map and spawn spots changed.";
	}
	if (moreFields <= 0) {
		return;
	}
	if (CREATURE_KINDS.includes(kind)) {
		return "Where it spawns changed in more places too.";
	}
	if (GEAR_KINDS.includes(kind)) {
		return "Its stats changed at more levels too.";
	}
	return hasRows ? "Smaller details changed too." : undefined;
}

/** One field change: a row, or counted in the tally, or left out. */
function fieldRow(
	change: FieldChange,
	kind: EntityKind,
	linked: LinkedRefs,
	tally: Tally
): ShownChange | undefined {
	const segments = pathSegments(change.path);
	const head = fieldName(segments[0]) ?? "";
	if (head === "refs") {
		const id = itemId(segments[1]) ?? "";
		if (change.before === undefined) {
			tally.refsAdded.add(id);
		} else if (change.after === undefined) {
			tally.refsRemoved.add(id);
		}
		return;
	}
	const text = TEXT_FIELDS[head];
	if (text && segments.length === 1) {
		return textRow(change, text);
	}
	if (head === "stats" && segments.length === 2) {
		return statRow(change, kind, fieldName(segments[1]) ?? "", linked, false);
	}
	if (head === "data") {
		return dataChange({ change, kind, linked, segments, tally });
	}
	return showChange(change, linked);
}

/** The changes of one record in one version, as a player reads them. */
export function tidyChanges(
	fields: readonly FieldChange[],
	kind: EntityKind,
	linked: LinkedRefs = {},
	moreFields = 0
): TidyChanges {
	const tally = newTally();
	const rows: ShownChange[] = [];
	for (const change of fields) {
		const row = fieldRow(change, kind, linked, tally);
		if (row && row.before?.text !== row.after?.text) {
			rows.push(row);
		}
	}
	const labels = new Set(rows.map((row) => row.label));
	const all = [...rows, ...tallyRows(tally, linked, labels)];
	return { note: noteOf(kind, tally, moreFields, all.length > 0), rows: all };
}

/** True when a version changed something a player can see in a record. */
export const showsChanges = (changes: TidyChanges): boolean =>
	changes.rows.length > 0 || changes.note !== undefined;

/**
 * The entries of a record's history worth a line: an added or removed record
 * always, a changed one only when something a player sees changed.
 */
export function shownEntries(
	entries: readonly HistoryEntry[],
	kind: EntityKind,
	linked: LinkedRefs = {}
): HistoryEntry[] {
	return entries.filter(
		(entry) =>
			entry.type !== "changed" ||
			showsChanges(tidyChanges(entry.fields, kind, linked, entry.moreFields))
	);
}
