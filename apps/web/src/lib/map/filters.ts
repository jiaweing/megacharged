import { CATEGORIES, type Category, isCategory } from "./model";

/**
 * One category's filter, the same on every map.
 * `only: false`: everything is on except `ids`.
 * `only: true`: only `ids` are on (empty: the whole category is off).
 */
export interface CategoryRule {
	ids: string[];
	only: boolean;
}

/** The reader's filters, shared by every area, rift and campaign map. */
export type Filters = Partial<Record<Category, CategoryRule>>;

export const NO_FILTERS: Filters = {};

/** Is one thing (group id) of a category switched on? */
export const isOn = (filters: Filters, cat: Category, id: string): boolean => {
	const rule = filters[cat];
	if (!rule) {
		return true;
	}
	return rule.only ? rule.ids.includes(id) : !rule.ids.includes(id);
};

/** Is the whole category switched off, on every map? */
export const isCategoryOff = (filters: Filters, cat: Category): boolean => {
	const rule = filters[cat];
	return Boolean(rule?.only && rule.ids.length === 0);
};

/** Is anything switched off anywhere, on this map or another? */
export const hasFilters = (filters: Filters): boolean =>
	Object.keys(filters).length > 0;

const withRule = (
	filters: Filters,
	cat: Category,
	rule: CategoryRule | undefined
): Filters => {
	const next = { ...filters };
	if (!rule || (!rule.only && rule.ids.length === 0)) {
		delete next[cat];
	} else {
		next[cat] = rule;
	}
	return next;
};

/** Turns a whole category on or off: every thing in it, on every map. */
export const setCategory = (
	filters: Filters,
	cat: Category,
	on: boolean
): Filters => withRule(filters, cat, on ? undefined : { ids: [], only: true });

/** Flips one thing. Things not on this map keep their own state. */
export const toggleThing = (
	filters: Filters,
	cat: Category,
	id: string
): Filters => {
	const rule = filters[cat] ?? { ids: [], only: false };
	const ids = rule.ids.includes(id)
		? rule.ids.filter((item) => item !== id)
		: [...rule.ids, id];
	return withRule(filters, cat, { ids, only: rule.only });
};

/** Turns one thing on, if it is off. */
export const revealThing = (
	filters: Filters,
	cat: Category,
	id: string
): Filters =>
	isOn(filters, cat, id) ? filters : toggleThing(filters, cat, id);

/** Every category on, or every category off. */
export const setEverything = (on: boolean): Filters =>
	on
		? NO_FILTERS
		: Object.fromEntries(
				CATEGORIES.map((cat) => [cat, { ids: [], only: true }])
			);

/** Reads saved filters, dropping anything that is not a known category or a list of ids. */
export const parseFilters = (text: string | null | undefined): Filters => {
	if (!text) {
		return NO_FILTERS;
	}
	try {
		const raw: unknown = JSON.parse(text);
		if (!raw || typeof raw !== "object") {
			return NO_FILTERS;
		}
		let filters: Filters = {};
		for (const [cat, value] of Object.entries(raw)) {
			if (!(isCategory(cat) && value && typeof value === "object")) {
				continue;
			}
			const { ids, only } = value as { ids?: unknown; only?: unknown };
			if (!Array.isArray(ids)) {
				continue;
			}
			filters = withRule(filters, cat, {
				ids: ids.filter((id): id is string => typeof id === "string"),
				only: only === true,
			});
		}
		return filters;
	} catch {
		return NO_FILTERS;
	}
};
