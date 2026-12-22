import type { EntitySummary } from "@mocodb/game-data/api";
import type { EntityKind } from "@mocodb/game-data/kinds";
import {
	listLead,
	type ShelfSort,
	shelfSort,
} from "@mocodb/game-data/stats/registry";

/** Cards of a list the page is sent with, and that each "Show more" adds. */
export const LIST_PAGE = 48;

/** The start of a kind's list, A to Z, and what its head says of the whole list. */
export interface ListSeed {
	/** The first cards; the browser asks for the rest (components/screen/browse-panel.tsx). */
	items: EntitySummary[];
	kind: EntityKind;
	/** The stat every card shows. */
	lead?: string;
	/** The stat the list can be sorted by. */
	sort?: ShelfSort;
	/** How many records the whole list has. */
	total: number;
}

/** A list page is sent with its first cards, not with all of its records twice. */
export const listSeed = (
	kind: EntityKind,
	items: EntitySummary[]
): ListSeed => ({
	items: items.slice(0, LIST_PAGE),
	kind,
	lead: listLead(kind, items),
	sort: shelfSort(kind, items),
	total: items.length,
});
