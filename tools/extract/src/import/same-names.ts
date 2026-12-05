import type { Release } from "./entity-factory";

/**
 * Records of one kind that the game shows under the same name. The game's
 * own flags tell some of them apart (a rift tier, a time limit, the campaign
 * copy of an area); those get a `variant` label. Records that no flag tells
 * apart are the same thing to a player, so one is shown and the others are
 * hidden: when unsure, hidden.
 */

export interface NamedItem {
	key: string;
	name: string;
	/** Stronger proof of being live sorts first; ties keep the table order. */
	rank?: number;
	release: Release;
	/** Set here, when the item shares its name with a differently flagged one. */
	variant?: string;
}

const byName = <T extends NamedItem>(items: T[]): T[][] => {
	const groups = new Map<string, T[]>();
	for (const item of items) {
		if (!item.release.released) {
			continue;
		}
		const id = item.name.trim().toLowerCase();
		groups.set(id, [...(groups.get(id) ?? []), item]);
	}
	return [...groups.values()].filter((group) => group.length > 1);
};

/**
 * Resolves every group of released items with the same name. `labelsOf`
 * returns one label per group member, built from game flags ("" when the
 * flags say nothing); items with the same label count as copies.
 */
export function resolveSameNames<T extends NamedItem>(
	items: T[],
	labelsOf: (group: T[]) => string[] = (group) => group.map(() => "")
): void {
	for (const group of byName(items)) {
		const labels = labelsOf(group);
		const kept = new Map<string, T>();
		const order = group
			.map((item, index) => ({ index, item, label: labels[index] ?? "" }))
			.sort(
				(a, b) => (b.item.rank ?? 0) - (a.item.rank ?? 0) || a.index - b.index
			);
		for (const { item, label } of order) {
			const keeper = kept.get(label);
			if (keeper) {
				item.release = {
					released: false,
					rule: `hidden: same name and game flags as ${keeper.key}`,
				};
			} else {
				kept.set(label, item);
			}
		}
		if (kept.size > 1) {
			for (const [label, item] of kept) {
				item.variant = label === "" ? undefined : label;
			}
		}
	}
}

const SECONDS_PER_MINUTE = 60;

/** "3 min" or "45 s" for a time limit in seconds. */
export const timeLabel = (seconds: number | undefined): string | undefined => {
	if (seconds === undefined || seconds <= 0) {
		return;
	}
	return seconds % SECONDS_PER_MINUTE === 0
		? `${seconds / SECONDS_PER_MINUTE} min`
		: `${seconds} s`;
};
