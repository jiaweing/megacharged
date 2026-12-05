import type {
	DiffChange,
	VersionDiff,
	VersionInfo,
} from "@mocodb/game-data/api";
import type { EntityKind } from "@mocodb/game-data/kinds";

import { SHELF_ORDER } from "@/lib/kind-style";

/**
 * Pure logic of the patch pages (/patches and /patches/[version]). The diff
 * itself is computed by the API from released records only.
 */

export const CHANGE_TYPES = ["added", "changed", "removed"] as const;
export type ChangeType = (typeof CHANGE_TYPES)[number];

export const CHANGE_LABEL: Record<ChangeType, string> = {
	added: "Added",
	changed: "Changed",
	removed: "Removed",
};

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
		groups.set(change.kind, [...(groups.get(change.kind) ?? []), change]);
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

/** Number of added, changed and removed records together. */
export const diffSize = (diff: VersionDiff): number =>
	CHANGE_TYPES.reduce((sum, type) => sum + diff[type].length, 0);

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

const dateFormat = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
	year: "numeric",
});

/** Import date as "3 Dec 2026" (UTC, so server and browser agree). */
export const importedOn = (info: VersionInfo): string =>
	dateFormat.format(new Date(info.importedAt));
