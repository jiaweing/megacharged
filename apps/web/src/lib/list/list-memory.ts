import { type LocalStore, localStore } from "@/lib/local-store";

import { EMPTY_LIST, type ListState } from "./list-view";

/**
 * What the reader last asked of each list. This tab remembers all of it, so
 * closing a record goes back to the same results; the browser keeps the
 * filters and the sort for the next visit, not the words typed.
 */

type Kept = Pick<ListState, "picked" | "sort">;

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string => typeof value === "string";

function keptOf(value: unknown): Kept | undefined {
	if (!isRecord(value)) {
		return;
	}
	const picked: Record<string, string[]> = {};
	for (const [id, values] of Object.entries(
		isRecord(value.picked) ? value.picked : {}
	)) {
		const texts = Array.isArray(values) ? values.filter(isText) : [];
		if (texts.length > 0) {
			picked[id] = texts;
		}
	}
	return { picked, ...(isText(value.sort) ? { sort: value.sort } : {}) };
}

/** The stored lists by id; anything that is not one is left out. */
export function parseLists(text: string | null): Record<string, Kept> {
	const lists: Record<string, Kept> = {};
	try {
		const stored: unknown = JSON.parse(text ?? "{}");
		for (const [id, value] of Object.entries(isRecord(stored) ? stored : {})) {
			const kept = keptOf(value);
			if (kept) {
				lists[id] = kept;
			}
		}
	} catch {
		// Not ours or cut short: as if nothing was kept.
	}
	return lists;
}

const saved: LocalStore<Record<string, Kept>> = localStore({
	keep: (lists) => Object.keys(lists).length > 0,
	name: "lists",
	parse: parseLists,
	version: 1,
});

const tab = new Map<string, ListState>();

/** What was last asked of a list, in this tab or on an earlier visit. Browser only. */
export const recallList = (id: string): ListState =>
	tab.get(id) ?? { ...EMPTY_LIST, ...saved.read()[id] };

/** Remembers it for this tab only, as what a shared link asked. */
export const holdList = (id: string, state: ListState): void => {
	tab.set(id, state);
};

/** Remembers what the reader asked, and keeps its filters and sort. */
export function rememberList(id: string, state: ListState): void {
	holdList(id, state);
	const { [id]: _, ...others } = saved.read();
	const { picked, sort } = state;
	const plain = Object.keys(picked).length === 0 && !sort;
	saved.write(
		plain ? others : { ...others, [id]: { picked, ...(sort ? { sort } : {}) } }
	);
}

/** Lets go of the words typed; the filters and the sort stay. */
export const forgetSearch = (id: string): void =>
	holdList(id, { ...recallList(id), search: "" });
