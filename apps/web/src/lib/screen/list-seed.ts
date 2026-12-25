import type { EntitySummary } from "@mocodb/game-data/api";
import type { EntityKind } from "@mocodb/game-data/kinds";
import {
	listLead,
	type ShelfSort,
	shelfSort,
} from "@mocodb/game-data/stats/registry";

import { kindFields, kindSpec } from "@/lib/list/kind-spec";
import { readList } from "@/lib/list/list-address";
import { EMPTY_LIST, type ListState, viewList } from "@/lib/list/list-view";

/** Cards of a list the page is sent with, and that each "Show more" adds. */
export const LIST_PAGE = 48;

/** The start of a kind's list as its address asks for it, and what its head says of the whole list. */
export interface ListSeed {
	/** The list has something to filter by. */
	filters: boolean;
	/** The first cards; the browser asks for the rest (components/screen/use-kind-list.ts). */
	items: EntitySummary[];
	kind: EntityKind;
	/** The stat every card shows. */
	lead?: string;
	/** How many records the search and filters leave. */
	matches: number;
	/** The stat the list can be sorted by. */
	sort?: ShelfSort;
	/** The search, filters and sort the address asks for. */
	state: ListState;
	/** How many records the whole list has. */
	total: number;
}

/** A list page is sent with its first cards, not with all of its records twice. */
export const listSeed = (
	kind: EntityKind,
	items: EntitySummary[],
	query: Record<string, string | string[] | undefined> = {}
): ListSeed => {
	const sort = shelfSort(kind, items);
	const spec = kindSpec(kind, sort);
	const state = readList(query, kindFields(kind));
	const shown = viewList(items, spec, state).items;
	return {
		filters: viewList(items, spec, EMPTY_LIST).facets.length > 0,
		items: shown.slice(0, LIST_PAGE),
		kind,
		lead: listLead(kind, items),
		matches: shown.length,
		sort,
		state,
		total: items.length,
	};
};
