import type { ResolvedRef } from "@mocodb/game-data/entity";
import {
	type FieldChange,
	type PathSegment,
	pathSegments,
} from "@mocodb/game-data/field-diff";
import { asRef, refId } from "@mocodb/game-data/public-view";
import type { TargetMeasure } from "@mocodb/game-data/targets";

import { entityHref, showStat } from "@/lib/kind-style";
import { spaceWords } from "@/lib/variants";

import {
	TARGET_LIST,
	targetFieldMeasure,
	targetItemWords,
	targetListText,
	targetNumberText,
	targetText,
} from "./history-targets";

/**
 * Field changes of the version history in the words the record pages use. A
 * path such as `stats.Cooldown ms` or `data.levels[2].Heal per hit` becomes a
 * label ("Cooldown", "Level 3 heal per hit") and its values are formatted by
 * the same helpers the page uses for that field (`showStat` for stats, so
 * milliseconds read as seconds). A path without words of its own falls back
 * to a readable form of the path; objects are summarised, never dumped.
 */

/** Names and slugs of released records, by "kind:key", as the API sends them. */
export type LinkedRefs = Record<string, ResolvedRef>;

/** One side of a change, ready to show: words, and a link when it names a released record. */
export interface ShownValue {
	href?: string;
	text: string;
}

export interface ShownChange {
	/** Absent when the field did not exist in the version before. */
	after?: ShownValue;
	/** Absent when the field does not exist any more. */
	before?: ShownValue;
	label: string;
	/** The original path, unique within one record's changes. */
	path: string;
}

/** How many field changes of one version show before the rest fold away. */
export const FIRST_FIELDS = 5;

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

/** A game id with words run together, such as "DragonlingWeakMelee". */
const RUN_TOGETHER = /[a-z][A-Z]/;
const DIGITS = /^\d+$/;

const decapitalise = (text: string): string =>
	text.charAt(0).toLowerCase() + text.slice(1);

const capitalise = (text: string): string =>
	text.charAt(0).toUpperCase() + text.slice(1);

/** "worldX" reads "world x", "gearType" reads "gear type". */
const fieldWords = (name: string): string => spaceWords(name).toLowerCase();

/** Words for keys inside `data` whose spaced-out name would not say it. */
const FIELD_WORDS: Record<string, string> = {
	gameMode: "mode",
	gearType: "type",
	kindLabel: "kind name",
	legend: "map legend",
	placements: "places on the map",
	tilePixels: "map scale",
	worldType: "world",
	worldX: "left edge on the campaign map",
	worldY: "top edge on the campaign map",
};

const wordsFor = (name: string): string =>
	FIELD_WORDS[name] ?? fieldWords(name);

/** Words for a list item: a record's name, a spawn zone, a variant or its number. */
function itemWords(listName: string, id: string, linked: LinkedRefs): string {
	const goal = listName === TARGET_LIST ? targetItemWords(id) : undefined;
	if (goal) {
		return goal;
	}
	if (DIGITS.test(id)) {
		const position = Number(id) + 1;
		return listName === "levels" ? `level ${position}` : `${position}`;
	}
	const [base, count] = id.split("#");
	const [target, zone] = (base ?? "").split("/");
	const named = refName(target ?? "", linked);
	const words = zone ? `${named}, zone ${zone}` : named;
	return count ? `${words} (${count})` : words;
}

/** Name of a referenced record by "kind:key", else its key spaced out. */
function refName(id: string, linked: LinkedRefs): string {
	const ref = linked[id];
	if (ref) {
		return ref.variant ? `${ref.name} (${ref.variant})` : ref.name;
	}
	const separator = id.indexOf(":");
	const key = separator < 0 ? id : id.slice(separator + 1);
	return RUN_TOGETHER.test(key) ? spaceWords(key) : key;
}

/** What one item of a list inside `data` is called on the page. */
const LIST_WORDS: Record<string, string> = {
	areas: "area",
	levels: "",
	links: "link",
	markers: "marker",
	objectives: "objective",
	spawns: "spawns in",
	steps: "step",
	/* A goal names itself ("Score goal 3"), see history-targets.ts. */
	targets: "",
	variants: "variant",
};

interface Labelled {
	label: string;
	/** The measure when the path ends in a goal's number, for value formatting. */
	measure?: TargetMeasure;
	/** The stat label when the path ends in a stat, for value formatting. */
	stat?: string;
}

/** True when a field name is a stat label: inside `stats` or a gear level. */
const isStatLabel = (
	previous: PathSegment | undefined,
	listName: string
): boolean =>
	(previous?.kind === "field" && previous.name === "stats") ||
	(previous?.kind === "item" && listName === "levels");

/**
 * Label of a path, and the stat it ends in when it is one. Words of one item
 * run together ("Level 3"); a field inside an item follows after a comma
 * ("Step 2, reward").
 */
export function labelOf(path: string, linked: LinkedRefs = {}): Labelled {
	const segments = pathSegments(path);
	const [head, ...rest] = segments;
	if (head?.kind !== "field") {
		return { label: capitalise(path) };
	}
	if (head.name === "refs") {
		return { label: "Linked entries" };
	}
	const parts = head.name === "data" ? rest : segments;
	const groups: string[][] = [[]];
	const current = (): string[] => groups.at(-1) ?? [];
	let stat: string | undefined;
	let measure: TargetMeasure | undefined;
	let listName = "";
	parts.forEach((segment, index) => {
		const previous = parts[index - 1];
		if (segment.kind === "item") {
			current().push(itemWords(listName, segment.id, linked));
			groups.push([]);
			return;
		}
		const goalMeasure =
			listName === TARGET_LIST && previous?.kind === "item"
				? targetFieldMeasure(previous.id, segment.name)
				: undefined;
		if (goalMeasure) {
			/* "Score goal 3" already says what the number is. */
			measure = goalMeasure;
			return;
		}
		if (isStatLabel(previous, listName)) {
			stat = segment.name;
			current().push(showStat({ label: stat, source: "", value: 0 }).label);
			return;
		}
		listName = segment.name;
		if (segment.name === "stats") {
			return;
		}
		const isList = parts[index + 1]?.kind === "item";
		current().push(
			isList
				? (LIST_WORDS[segment.name] ?? wordsFor(segment.name))
				: wordsFor(segment.name)
		);
	});
	const label = groups
		.map((group) => group.filter((word) => word !== "").join(" "))
		.filter((group) => group !== "")
		.map((group, index) => (index === 0 ? group : decapitalise(group)))
		.join(", ");
	return { label: capitalise(label || wordsFor(head.name)), measure, stat };
}

type Plain = Record<string, unknown>;

const isPlain = (value: unknown): value is Plain =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** A reference as words and a link to its page when it is released. */
function showRef(id: string, linked: LinkedRefs): ShownValue {
	const ref = linked[id];
	return ref
		? { href: entityHref(ref.kind, ref.slug), text: refName(id, linked) }
		: { text: refName(id, linked) };
}

/** Keys that name what an object is about, in the order they are tried. */
const ABOUT_KEYS = ["ref", "area", "from"] as const;
const TEXT_KEYS = ["label", "name", "text", "character"] as const;
const SHORT_OBJECT = 4;
const SHORT_LIST = 5;

const plainWords = (value: unknown): string => {
	if (typeof value === "boolean") {
		return value ? "Yes" : "No";
	}
	if (typeof value === "number") {
		return number.format(value);
	}
	return String(value);
};

/** A summary of an object: the record it is about, its own name, or its few values. */
function showObject(value: Plain, linked: LinkedRefs): ShownValue {
	const goal = targetText(value);
	if (goal) {
		return { text: goal };
	}
	const self = asRef(value);
	if (self) {
		return showRef(refId(self.kind, self.key), linked);
	}
	if (typeof value.label === "string" && "value" in value) {
		return {
			text: showStat({
				label: value.label,
				source: "",
				value: value.value as never,
			}).value,
		};
	}
	for (const key of ABOUT_KEYS) {
		const ref = asRef(value[key]);
		if (ref) {
			return showRef(refId(ref.kind, ref.key), linked);
		}
	}
	for (const key of TEXT_KEYS) {
		const text = value[key];
		if (typeof text === "string" && text !== "") {
			return { text: key === "character" ? spaceWords(text) : text };
		}
	}
	const entries = Object.entries(value).filter(
		([, inner]) => !(isPlain(inner) || Array.isArray(inner))
	);
	if (entries.length > 0 && entries.length <= SHORT_OBJECT) {
		return {
			text: entries
				.map(([key, inner]) => `${wordsFor(key)} ${plainWords(inner)}`)
				.join(", "),
		};
	}
	const size = Object.keys(value).length;
	return { text: `${size} ${size === 1 ? "value" : "values"}` };
}

/**
 * One side of a change in words. `stat` formats it as that stat on the page,
 * `measure` as a goal's points or time.
 */
export function showValue(
	value: unknown,
	linked: LinkedRefs = {},
	stat?: string,
	measure?: TargetMeasure
): ShownValue {
	if (measure !== undefined && typeof value === "number") {
		return { text: targetNumberText(value, measure) };
	}
	if (stat !== undefined && !(isPlain(value) || Array.isArray(value))) {
		return {
			text: showStat({ label: stat, source: "", value: value as never }).value,
		};
	}
	if (Array.isArray(value)) {
		if (value.length === 0) {
			return { text: "none" };
		}
		const goals = targetListText(value, SHORT_LIST);
		if (goals) {
			return { text: goals };
		}
		if (value.length > SHORT_LIST) {
			return { text: `${value.length} items` };
		}
		return {
			text: value.map((item) => showValue(item, linked).text).join(", "),
		};
	}
	if (isPlain(value)) {
		return showObject(value, linked);
	}
	if (value === null || value === "") {
		return { text: "none" };
	}
	return { text: plainWords(value) };
}

/** A field change as label, before and after in the words of the page. */
export function showChange(
	change: FieldChange,
	linked: LinkedRefs = {}
): ShownChange {
	const { label, measure, stat } = labelOf(change.path, linked);
	return {
		after:
			change.after === undefined
				? undefined
				: showValue(change.after, linked, stat, measure),
		before:
			change.before === undefined
				? undefined
				: showValue(change.before, linked, stat, measure),
		label,
		path: change.path,
	};
}

/** "and 3 more changes", for the field changes left out by the API. */
export const moreChanges = (count: number): string =>
	`and ${number.format(count)} more ${count === 1 ? "change" : "changes"}`;

/**
 * The "In the data since <version>" line under the version a record page
 * shows, or null when it would only repeat that version: with one game
 * version in Megacharged, and for a record that is new in the version shown.
 */
export function firstSeenNote(entity: {
	firstSeenVersion?: string | null;
	gameVersion: string;
}): string | null {
	const first = entity.firstSeenVersion;
	return first && first !== entity.gameVersion
		? `In the data since ${first}`
		: null;
}
