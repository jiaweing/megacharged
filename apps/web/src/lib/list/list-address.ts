import { EMPTY_LIST, type ListState } from "./list-view";

/**
 * A Browse list's search, filters and sort in the address, next to the map's
 * own state: "/db/outfits?rarity=Epic&collection=Bubble+Rush&sort=rarity".
 * A field with several picks repeats its name. The names here are the
 * list's; everything else in the query string is the map's (lib/map/model.ts).
 */

const SEARCH = "search";
const SORT = "sort";

/** Every name a list writes: its search, its sort and the fields of kind-spec.ts. */
export const LIST_PARAMS: ReadonlySet<string> = new Set([
	SEARCH,
	"rarity",
	"collection",
	"source",
	"weapon",
	"golden",
	"world",
	"hunters",
	SORT,
]);

/** Longer text in an address is cut, and more picks are dropped: nobody types those. */
const TEXT_MAX = 80;
const PICKS_MAX = 60;

type Query = Record<string, string | string[] | undefined>;

const valuesOf = (query: Query, name: string): string[] => [
	...new Set(
		[query[name] ?? []]
			.flat()
			.slice(0, PICKS_MAX)
			.map((value) => value.slice(0, TEXT_MAX))
			.filter(Boolean)
	),
];

/** What an address asks of a list with these fields. */
export function readList(query: Query, fields: readonly string[]): ListState {
	const [search = ""] = valuesOf(query, SEARCH);
	const [sort] = valuesOf(query, SORT);
	const picked = Object.fromEntries(
		fields
			.map((id) => [id, valuesOf(query, id)] as const)
			.filter(([, values]) => values.length > 0)
	);
	return { ...EMPTY_LIST, picked, search, ...(sort ? { sort } : {}) };
}

/** The same from the address bar's query string. */
export function readListSearch(
	search: string,
	fields: readonly string[]
): ListState {
	const params = new URLSearchParams(search);
	return readList(
		Object.fromEntries(
			[...LIST_PARAMS].map((name) => [name, params.getAll(name)])
		),
		fields
	);
}

/** The query string of a list's state, without a question mark; empty for the plain list. */
export function writeList({ picked, search, sort }: ListState): string {
	const params = new URLSearchParams();
	const text = search.trim();
	if (text) {
		params.set(SEARCH, text);
	}
	for (const name of LIST_PARAMS) {
		for (const value of picked[name] ?? []) {
			params.append(name, value);
		}
	}
	if (sort) {
		params.set(SORT, sort);
	}
	return params.toString();
}

/** A query string taken apart, each part word for word: the list's and the map's. */
export function splitQuery(search: string): { list: string; map: string } {
	const parts = search.replace("?", "").split("&").filter(Boolean);
	const isList = (part: string) => LIST_PARAMS.has(part.split("=", 1)[0] ?? "");
	return {
		list: parts.filter(isList).join("&"),
		map: parts.filter((part) => !isList(part)).join("&"),
	};
}

/** A path with these query strings behind it, the empty ones left out. */
export function addressOf(path: string, ...queries: string[]): string {
	const query = queries.filter(Boolean).join("&");
	return query ? `${path}?${query}` : path;
}
