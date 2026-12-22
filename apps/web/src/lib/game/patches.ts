import type {
	ChangeCounts,
	DiffChange,
	VersionDiff,
	VersionInfo,
} from "@mocodb/game-data/api";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { CHANGE_TYPES, type ChangeType } from "@mocodb/game-data/records";

import { SHELF_ORDER } from "@/lib/kind-style";

/**
 * Pure logic of the patch pages (/patches and /patches/[version]). The diff
 * itself is computed by the API from released records only.
 */

export const CHANGE_LABEL: Record<ChangeType, string> = {
	added: "Added",
	changed: "Changed",
	removed: "Removed",
};

/** Tag colour of each kind of change, on the patch pages and in a record's history. */
export const CHANGE_TONE = {
	added: "mint",
	changed: "amber",
	removed: "orange",
} as const satisfies Record<ChangeType, string>;

export interface KindGroup {
	items: DiffChange[];
	kind: EntityKind;
}

const shelfIndex = (kind: EntityKind): number => {
	const index = SHELF_ORDER.indexOf(kind);
	return index < 0 ? SHELF_ORDER.length : index;
};

/** Changes grouped by kind in shelf order, names A to Z inside each group, variants in number order. */
export function groupByKind(changes: readonly DiffChange[]): KindGroup[] {
	const groups = new Map<EntityKind, DiffChange[]>();
	for (const change of changes) {
		const group = groups.get(change.kind);
		if (group) {
			group.push(change);
		} else {
			groups.set(change.kind, [change]);
		}
	}
	return [...groups.entries()]
		.sort(([a], [b]) => shelfIndex(a) - shelfIndex(b))
		.map(([kind, items]) => ({
			items: [...items].sort(
				(a, b) =>
					a.name.localeCompare(b.name) ||
					(a.variant ?? "").localeCompare(b.variant ?? "", undefined, {
						numeric: true,
					})
			),
			kind,
		}));
}

/** One kind of change of a version, and how many records it took in. */
export interface ChangeSection {
	count: number;
	/** `total` is every change of the kind; `items` may hold only the first. */
	groups: (KindGroup & { total: number })[];
	type: ChangeType;
}

/**
 * What a version changed, section by section, with the first `limit` changes
 * in reading order. The counts are always of all of them; a kind none of
 * whose changes made it is left out.
 */
export function changeSections(
	diff: VersionDiff,
	limit = Number.POSITIVE_INFINITY
): ChangeSection[] {
	const sections: ChangeSection[] = [];
	let left = limit;
	for (const type of CHANGE_TYPES) {
		const groups: ChangeSection["groups"] = [];
		for (const { items, kind } of groupByKind(diff[type])) {
			const first = items.slice(0, left);
			left -= first.length;
			if (first.length > 0) {
				groups.push({ items: first, kind, total: items.length });
			}
		}
		if (diff[type].length > 0) {
			sections.push({ count: diff[type].length, groups, type });
		}
	}
	return sections;
}

/** Added, changed and removed record counts of a diff. */
export const diffCounts = (diff: VersionDiff): ChangeCounts => ({
	added: diff.added.length,
	changed: diff.changed.length,
	removed: diff.removed.length,
});

/** Number of added, changed and removed records together. */
export const countTotal = (counts: ChangeCounts): number =>
	CHANGE_TYPES.reduce((sum, type) => sum + counts[type], 0);

/** Number of added, changed and removed records of a diff together. */
export const diffSize = (diff: VersionDiff): number =>
	countTotal(diffCounts(diff));

/** Released records in a version, all kinds together. */
export const versionTotal = (info: VersionInfo): number =>
	Object.values(info.counts).reduce((sum, n) => sum + (n ?? 0), 0);

/** Released record counts of a version in shelf order, empty kinds left out. */
export function kindCounts(
	info: VersionInfo
): { count: number; kind: EntityKind }[] {
	return SHELF_ORDER.map((kind) => ({
		count: info.counts[kind] ?? 0,
		kind,
	})).filter((entry) => entry.count > 0);
}

/** A version compared with the one before it that changed no released record. */
export const isQuiet = (info: VersionInfo): boolean =>
	Boolean(info.previousVersion && info.changes) &&
	countTotal(info.changes as ChangeCounts) === 0;

/**
 * The version list split in the versions that changed something (and the
 * first one, which the rest are compared with) and the quiet ones, so the list
 * shows only versions worth opening and names the quiet ones in one line.
 */
export function splitQuiet(versions: readonly VersionInfo[]): {
	changed: VersionInfo[];
	quiet: VersionInfo[];
} {
	return {
		changed: versions.filter((info) => !isQuiet(info)),
		quiet: versions.filter(isQuiet),
	};
}

/**
 * The versions next to one in a newest-first list: `older` is the one it is
 * compared with, `newer` the one after it.
 */
export function neighbours(
	versions: readonly VersionInfo[],
	gameVersion: string
): { newer?: string; older?: string } {
	const index = versions.findIndex((v) => v.gameVersion === gameVersion);
	if (index < 0) {
		return {};
	}
	return {
		newer: versions[index - 1]?.gameVersion,
		older: versions[index + 1]?.gameVersion,
	};
}

const dateFormat = (timeZone: string) =>
	new Intl.DateTimeFormat("en-GB", {
		day: "numeric",
		month: "short",
		timeZone,
		year: "numeric",
	});

/** Release days are calendar days, so they never move with the reader's zone. */
const calendarDay = dateFormat("UTC");

/** Import date as "3 Dec 2026", on the day it was in the given time zone. */
export const importedOn = (info: VersionInfo, timeZone: string): string =>
	dateFormat(timeZone).format(new Date(info.importedAt));

/** A store release day (YYYY-MM-DD) as "1 Dec 2026". */
export const releaseDay = (day: string): string =>
	calendarDay.format(new Date(`${day}T00:00:00Z`));
