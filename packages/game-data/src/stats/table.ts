import type { Stat } from "../entity";
import type { EntityKind } from "../kinds";
import { showStats, showValue } from "./registry";

export interface StatTable {
	/** One column per stat any row shows, in registry order. */
	columns: { hint?: string; label: string; source: string }[];
	/** Per row, the words of each column; "" where the row does not set it. */
	rows: string[][];
}

/**
 * The levels of a piece of gear as one table: a column for every kept stat
 * any level shows, so a level that sets other columns than the first still
 * lines up under the right heading. A fact of the whole item (the level it
 * unlocks around) is no level's stat and gets no column.
 */
export function statTable(
	kind: EntityKind,
	rows: readonly (readonly Stat[])[]
): StatTable {
	const shownRows = rows.map((row) => showStats(kind, row, "level"));
	const firstOfEach = new Map<string, Stat>();
	for (const row of rows) {
		for (const stat of row) {
			const shows =
				showValue(kind, stat.source, stat.value, "level") !== undefined;
			if (shows && !firstOfEach.has(stat.source)) {
				firstOfEach.set(stat.source, stat);
			}
		}
	}
	// showStats puts one stat per column in registry order and drops the rest.
	const columns = showStats(kind, [...firstOfEach.values()], "level").map(
		({ hint, label, source }) => ({ hint, label, source })
	);
	return {
		columns,
		rows: shownRows.map((row) =>
			columns.map(
				(column) =>
					row.find((shown) => shown.source === column.source)?.value ?? ""
			)
		),
	};
}
