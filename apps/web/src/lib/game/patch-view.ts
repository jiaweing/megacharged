import type { DiffChange, VersionDiff } from "@mocodb/game-data/api";

import { tidyChanges } from "./history-tidy";
import { type ChangeSection, changeSections, type PatchItem } from "./patches";

/**
 * What a patch page shows of one game version, and nothing else. The API
 * sends every field that differs, and the names of the records in them: for
 * 14.4.0 that was 0.9 MB of a 1.7 MB page, read for 0.13 MB of words. The
 * server puts the changes in those words first, so a phone is sent nothing
 * it does not show. Pure.
 */
export interface PatchView {
	gameVersion: string;
	previousVersion?: string;
	/** Every change, in reading order; a kind of change there were none of is left out. */
	sections: ChangeSection[];
}

export function patchView(diff: VersionDiff): PatchView {
	const inWords = ({
		fields = [],
		moreFields,
		...item
	}: DiffChange): PatchItem => ({
		...item,
		changes: tidyChanges(fields, item.kind, diff.linked, moreFields),
	});
	return {
		gameVersion: diff.gameVersion,
		previousVersion: diff.previousVersion,
		sections: changeSections({
			added: diff.added,
			changed: diff.changed.map(inWords),
			removed: diff.removed,
		}),
	};
}

/**
 * The sections with only the first `limit` changes in reading order. The
 * counts stay those of all of them; a kind none of whose changes made it is
 * left out.
 */
export function cutSections(
	sections: readonly ChangeSection[],
	limit = Number.POSITIVE_INFINITY
): ChangeSection[] {
	let left = limit;
	return sections.map((section) => {
		const groups: ChangeSection["groups"] = [];
		for (const group of section.groups) {
			const items = group.items.slice(0, left);
			left -= items.length;
			if (items.length > 0) {
				groups.push({ ...group, items });
			}
		}
		return { ...section, groups };
	});
}

/** How much of the page a change takes: itself, and each row of what changed in it. */
const rowsOf = (item: PatchItem): number =>
	1 + (item.changes?.rows.length ?? 0);

/**
 * How many changes are on the page after each step of drawing them: `first`
 * at once, then about `rows` rows at a time. A change is never split, so one
 * with more rows than that is a step of its own. The last step has them all.
 */
export function drawSteps(
	sections: readonly ChangeSection[],
	first: number,
	rows: number
): number[] {
	const sizes = sections.flatMap((section) =>
		section.groups.flatMap((group) => group.items.map(rowsOf))
	);
	let shown = Math.min(first, sizes.length);
	const steps = [shown];
	let used = 0;
	for (const size of sizes.slice(shown)) {
		if (used > 0 && used + size > rows) {
			steps.push(shown);
			used = 0;
		}
		shown += 1;
		used += size;
	}
	if (used > 0) {
		steps.push(shown);
	}
	return steps;
}
