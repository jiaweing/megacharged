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
