"use client";

import { useMemo, useSyncExternalStore } from "react";

import {
	type Filters,
	hasFilters,
	isCategoryOff,
	isOn,
	NO_FILTERS,
	parseFilters,
	revealThing,
	setCategory,
	setEverything,
	toggleThing,
} from "@/lib/map/filters";
import {
	CATEGORIES,
	type Category,
	type Stage,
	type StageMarker,
} from "@/lib/map/model";

/** How a category's switch reads: all of it on, none, or only some things. */
export type Shown = "on" | "off" | "some";

/** Where the browser keeps the reader's filters, one set for every map. */
const FILTERS_KEY = "megacharged.map.filters";

const listeners = new Set<() => void>();
let cachedText: string | null | undefined;
let cached: Filters = NO_FILTERS;

const readStored = (): Filters => {
	let text: string | null = null;
	try {
		text = window.localStorage.getItem(FILTERS_KEY);
	} catch {
		// Storage is switched off; the filters last for this page only.
		return cached;
	}
	if (text !== cachedText) {
		cachedText = text;
		cached = parseFilters(text);
	}
	return cached;
};

const save = (filters: Filters) => {
	cached = filters;
	const text = hasFilters(filters) ? JSON.stringify(filters) : null;
	cachedText = text;
	try {
		if (text) {
			window.localStorage.setItem(FILTERS_KEY, text);
		} else {
			window.localStorage.removeItem(FILTERS_KEY);
		}
	} catch {
		// Storage is switched off; the filters last for this page only.
	}
	for (const listener of listeners) {
		listener();
	}
};

const subscribe = (listener: () => void) => {
	listeners.add(listener);
	// Another tab changed the filters.
	const onStorage = (event: StorageEvent) => {
		if (event.key === FILTERS_KEY || event.key === null) {
			listener();
		}
	};
	window.addEventListener("storage", onStorage);
	return () => {
		listeners.delete(listener);
		window.removeEventListener("storage", onStorage);
	};
};

export interface MapFilters {
	/** Everything on this map is on. */
	allOn: boolean;
	/** Anything is switched off, on this map or another. */
	anyFilters: boolean;
	/** Categories with nothing on, on this map. */
	hidden: Category[];
	/** Things on this map that are off inside a category that still shows something. */
	offItems: string[];
	/** Everything on again, on every map. */
	reset: () => void;
	/** Turns the thing on again. Used when the reader picks it. */
	reveal: (group: string) => void;
	setAll: (on: boolean) => void;
	/** The markers that get a pin: things that are switched off stay out. */
	shownMarkers: StageMarker[];
	stateOf: (cat: Category) => Shown;
	/** On: everything in it off. Off or some: everything in it on. Every map. */
	toggleCategory: (cat: Category) => void;
	toggleItem: (group: string) => void;
}

/**
 * The reader's filters as they apply to one map. The choice itself is global:
 * a thing switched off stays off on every area, rift and campaign map, and
 * after a reload. Things that are not on this map keep their saved state.
 */
export function useMapFilters(stage: Stage): MapFilters {
	const filters = useSyncExternalStore(subscribe, readStored, () => NO_FILTERS);

	const view = useMemo(() => {
		const things = [...stage.groups, ...stage.unplaced];
		const catOf = new Map(things.map((group) => [group.id, group.cat]));
		const stateOf = (cat: Category): Shown => {
			if (isCategoryOff(filters, cat)) {
				return "off";
			}
			const here = stage.groups.filter((group) => group.cat === cat);
			const on = here.filter((group) => isOn(filters, cat, group.id)).length;
			if (on === here.length) {
				return "on";
			}
			return on === 0 ? "off" : "some";
		};
		const hidden = CATEGORIES.filter((cat) => stateOf(cat) === "off");
		const offItems = things
			.filter(
				(group) =>
					!(hidden.includes(group.cat) || isOn(filters, group.cat, group.id))
			)
			.map((group) => group.id);
		const shownMarkers = hasFilters(filters)
			? stage.markers.filter((marker) => isOn(filters, marker.cat, marker.g))
			: stage.markers;
		return { catOf, hidden, offItems, shownMarkers, stateOf };
	}, [filters, stage]);

	const { catOf, hidden, offItems, shownMarkers, stateOf } = view;

	const withThing =
		(change: (all: Filters, cat: Category, id: string) => Filters) =>
		(group: string) => {
			const cat = catOf.get(group);
			if (cat) {
				save(change(readStored(), cat, group));
			}
		};

	return {
		allOn: hidden.length === 0 && offItems.length === 0,
		anyFilters: hasFilters(filters),
		hidden,
		offItems,
		reset: () => save(NO_FILTERS),
		reveal: withThing(revealThing),
		setAll: (on) => save(setEverything(on)),
		shownMarkers,
		stateOf,
		toggleCategory: (cat) =>
			save(setCategory(readStored(), cat, stateOf(cat) !== "on")),
		toggleItem: withThing(toggleThing),
	};
}
