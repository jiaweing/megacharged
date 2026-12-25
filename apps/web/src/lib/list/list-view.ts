import { searchWords } from "@mocodb/game-data/search";

/**
 * Search, filters and sorting of one list, pure: what of it is shown and how
 * many records each filter option would leave. The Browse lists
 * (kind-spec.ts) and the map picker (map-spec.ts) say what their items are
 * filtered by, and both draw it with components/list.
 */

/** Something a list can be filtered by. */
export interface ListField<T> {
	/** One yes or no question: offered when some items have it and some do not. */
	flag?: boolean;
	/** Its name in the address and in what the browser keeps. */
	id: string;
	label: string;
	/** What an option is called; its value when absent. */
	nameOf?: (value: string) => string;
	/** Where an option goes in its group, lowest first; by name when absent. */
	rank?: (value: string) => number;
	/** The options an item belongs to; none when the data does not say. */
	valuesOf: (item: T) => readonly string[];
}

export interface ListSort<T> {
	/** Absent: the order the list came in. Equal items keep that order. */
	compare?: (a: T, b: T) => number;
	id: string;
	label: string;
}

/** How a kind of list is searched, filtered and sorted. */
export interface ListSpec<T> {
	fields: readonly ListField<T>[];
	/** The first one is the default. */
	sorts: readonly ListSort<T>[];
	/** The words an item is found by. */
	textOf: (item: T) => string;
}

/** What the reader asked of a list. */
export interface ListState {
	/** Picked option values by field; a field with none picked is absent. */
	picked: Readonly<Record<string, readonly string[]>>;
	search: string;
	/** Absent: the list's default order. */
	sort?: string;
}

export interface FacetOption {
	/** How many items the list would show with only this option of its field picked. */
	count: number;
	name: string;
	picked: boolean;
	value: string;
}

/** A field with the options that lead somewhere. */
export interface Facet {
	id: string;
	label: string;
	options: FacetOption[];
}

export interface ListView<T> {
	facets: Facet[];
	items: T[];
}

export const EMPTY_LIST: ListState = { picked: {}, search: "" };

const collator = new Intl.Collator("en", { numeric: true });

/** Names in reading order: "Rift 2" before "Rift 10". */
export const byName = (a: string, b: string): number => collator.compare(a, b);

/** The search text of each item, folded once: a list is searched on every key. */
const folded = new WeakMap<object, WeakMap<object, string>>();

function foldedText<T extends object>(
	item: T,
	textOf: (item: T) => string
): string {
	let texts = folded.get(textOf);
	if (!texts) {
		texts = new WeakMap();
		folded.set(textOf, texts);
	}
	let text = texts.get(item);
	if (text === undefined) {
		text = searchWords(textOf(item)).join(" ");
		texts.set(item, text);
	}
	return text;
}

const pickedOf = (state: ListState, id: string): readonly string[] =>
	state.picked[id] ?? [];

/** Every option of a field anywhere in the list, picked ones too. */
function facetOf<T>(
	field: ListField<T>,
	items: readonly T[],
	picked: readonly string[],
	counts: ReadonlyMap<string, number>
): Facet | undefined {
	const values = new Set<string>();
	let without = 0;
	for (const item of items) {
		const own = field.valuesOf(item);
		if (own.length === 0) {
			without += 1;
		}
		for (const value of own) {
			values.add(value);
		}
	}
	// One option for the whole list tells nothing apart.
	const useful = field.flag ? values.size > 0 && without > 0 : values.size > 1;
	if (!(useful || picked.length > 0)) {
		return;
	}
	const { nameOf = (value: string) => value, rank = () => 0 } = field;
	const options = [...new Set([...values, ...picked])]
		.map((value) => ({
			count: counts.get(value) ?? 0,
			name: nameOf(value),
			picked: picked.includes(value),
			value,
		}))
		.filter((option) => option.count > 0 || option.picked)
		.sort(
			(a, b) => rank(a.value) - rank(b.value) || byName(a.name, b.name)
		);
	return options.length > 0
		? { id: field.id, label: field.label, options }
		: undefined;
}

/**
 * The items that match the search and every field's picks, sorted, and the
 * options left to pick. Picks of one field widen it (Epic or Legendary),
 * fields narrow each other (Epic and Paper Hats). An option's count is what
 * picking it alone in its field would show, so none of them leads nowhere.
 */
export function viewList<T extends object>(
	items: readonly T[],
	spec: ListSpec<T>,
	state: ListState
): ListView<T> {
	const words = searchWords(state.search);
	const counts = spec.fields.map(() => new Map<string, number>());
	const shown: T[] = [];
	for (const item of items) {
		const text = words.length > 0 ? foldedText(item, spec.textOf) : "";
		if (!words.every((word) => text.includes(word))) {
			continue;
		}
		const values = spec.fields.map((field) => field.valuesOf(item));
		const missed = spec.fields.flatMap((field, index) => {
			const picked = pickedOf(state, field.id);
			const fits =
				picked.length === 0 ||
				values[index]?.some((value) => picked.includes(value));
			return fits ? [] : [index];
		});
		if (missed.length === 0) {
			shown.push(item);
		}
		for (const [index, own] of values.entries()) {
			// Counted for a field when every other field lets the item through.
			if (missed.every((other) => other === index)) {
				for (const value of own) {
					const count = counts[index];
					count?.set(value, (count.get(value) ?? 0) + 1);
				}
			}
		}
	}
	const compare = sortOf(spec, state)?.compare;
	return {
		facets: spec.fields.flatMap(
			(field, index) =>
				facetOf(
					field,
					items,
					pickedOf(state, field.id),
					counts[index] ?? new Map()
				) ?? []
		),
		items: compare ? shown.sort(compare) : shown,
	};
}

/** The sort in use: the picked one, or the first when the list has no such sort. */
export const sortOf = <T>(
	{ sorts }: Pick<ListSpec<T>, "sorts">,
	{ sort }: ListState
): ListSort<T> | undefined =>
	sorts.find((item) => item.id === sort) ?? sorts[0];

/** Is part of the list left out by the search or a filter? */
export const narrowed = (state: ListState): boolean =>
	searchWords(state.search).length > 0 ||
	Object.values(state.picked).some((values) => values.length > 0);

/** The whole list in its default order. */
export const isPlain = (state: ListState): boolean =>
	state.search === "" && !state.sort && !narrowed(state);

const signature = ({ picked, search, sort }: ListState): string =>
	JSON.stringify([
		search,
		sort ?? "",
		Object.entries(picked)
			.filter(([, values]) => values.length > 0)
			.map(([id, values]) => [id, [...values].sort()] as const)
			.sort(([a], [b]) => byName(a, b)),
	]);

export const sameList = (a: ListState, b: ListState): boolean =>
	a === b || signature(a) === signature(b);

/** Picks an option, or lets go of it. */
export function togglePick(
	state: ListState,
	id: string,
	value: string
): ListState {
	const before = pickedOf(state, id);
	const after = before.includes(value)
		? before.filter((item) => item !== value)
		: [...before, value];
	const { [id]: _, ...others } = state.picked;
	return {
		...state,
		picked: after.length > 0 ? { ...others, [id]: after } : others,
	};
}

/** Shows the whole list again; the order stays. */
export const clearList = ({ sort }: ListState): ListState =>
	sort ? { ...EMPTY_LIST, sort } : EMPTY_LIST;
