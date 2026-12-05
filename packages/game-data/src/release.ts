import allowlistFile from "../release-allowlist.json";
import { type EntityKind, isEntityKind } from "./kinds";

export interface AllowlistEntry {
	key: string;
	kind: EntityKind;
	note: string;
	/** Public official page that shows the entity is in the released game. */
	source: string;
}

/** Hosts that count as public official sources. */
export const OFFICIAL_SOURCE_HOSTS = [
	"supercell.com",
	"play.google.com",
	"apps.apple.com",
] as const;

const isOfficialHost = (host: string): boolean =>
	OFFICIAL_SOURCE_HOSTS.some(
		(allowed) => host === allowed || host.endsWith(`.${allowed}`)
	);

/** Returns the problems of one raw allowlist entry; an empty list means valid. */
export function allowlistEntryProblems(entry: unknown): string[] {
	if (typeof entry !== "object" || entry === null) {
		return ["entry is not an object"];
	}
	const { kind, key, source, note } = entry as Record<string, unknown>;
	const problems: string[] = [];
	if (typeof kind !== "string" || !isEntityKind(kind)) {
		problems.push(`unknown kind ${String(kind)}`);
	}
	if (typeof key !== "string" || key === "") {
		problems.push("missing key");
	}
	if (typeof note !== "string" || note.trim() === "") {
		problems.push("missing note");
	}
	let url: URL | undefined;
	try {
		url = typeof source === "string" ? new URL(source) : undefined;
	} catch {
		url = undefined;
	}
	if (url?.protocol !== "https:" || !isOfficialHost(url.hostname)) {
		problems.push(
			`source must be an https link on ${OFFICIAL_SOURCE_HOSTS.join(", ")}`
		);
	}
	return problems;
}

export function parseAllowlist(raw: unknown): AllowlistEntry[] {
	const { entries } = raw as { entries?: unknown };
	if (!Array.isArray(entries)) {
		throw new Error("release allowlist needs an entries array");
	}
	entries.forEach((entry, index) => {
		const problems = allowlistEntryProblems(entry);
		if (problems.length > 0) {
			throw new Error(
				`release allowlist entry ${index}: ${problems.join("; ")}`
			);
		}
	});
	return entries as AllowlistEntry[];
}

export const releaseAllowlist: AllowlistEntry[] = parseAllowlist(allowlistFile);

export const isAllowlisted = (
	kind: EntityKind,
	key: string,
	list = releaseAllowlist
): boolean => list.some((entry) => entry.kind === kind && entry.key === key);

/** Markers in names that the developers use for content that is not live. */
export const NOT_LIVE_NAME =
	/(^|[_\s-])(test|testing|debug|tmp|temp|wip|placeholder|playground|dpstest|healtest|old)([_\s\d-]|$)/i;

/** Words of a developer identifier that mark prototypes, vertical slices and scaffolds. */
const NOT_LIVE_KEY_WORDS = new Set(["proto", "prototype", "slice", "template"]);
/** Ordinary words that end in "test". */
const NOT_TEST_WORDS = new Set([
	"contest",
	"fastest",
	"greatest",
	"latest",
	"protest",
]);
const NOT_LETTERS = /[^a-z]+/;

/**
 * True when a developer identifier (row name, map or prop file name) carries
 * a test, debug or prototype marker. Stricter than NOT_LIVE_NAME: a word that
 * starts or ends in "test" counts too (joshtest, testground). Not for English
 * names, where "slice" is an ordinary word.
 */
export const isNotLiveKey = (key: string): boolean =>
	NOT_LIVE_NAME.test(key) ||
	key
		.toLowerCase()
		.split(NOT_LETTERS)
		.some(
			(word) =>
				NOT_LIVE_KEY_WORDS.has(word) ||
				((word.startsWith("test") || word.endsWith("test")) &&
					!NOT_TEST_WORDS.has(word))
		);

/** Scene code words of the developers: w01, ch3, c01, dg, dg05, oa02, rd02, soa, obd. */
const SCENE_CODE_WORD =
	/(^|[\s_-])(w\d{2}|ch\d{1,2}|c\d{2}|dg\d*|oa\d*|rd\d+|soa|obd)([\s_-]|$)/i;

/**
 * True when the "English name" of a scene is still its code written out
 * ("W01 Dg Freeze In Time", "Ch3 Dg05", "Obd Wave Machine - Easy"): the
 * developers have not named it for players yet.
 */
export const isSceneCodeName = (name: string): boolean =>
	SCENE_CODE_WORD.test(name);
