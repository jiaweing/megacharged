"use client";

import { useMemo, useState } from "react";

import {
	CATEGORIES,
	type Category,
	type Stage,
	type StageMarker,
} from "@/lib/map/model";

/** How a category's switch reads: all of it on, none, or only some things. */
export type Shown = "on" | "off" | "some";

export interface MapFilters {
	/** Every category on and nothing switched off on its own. */
	allOn: boolean;
	hidden: Category[];
	/** Things (group ids) switched off one by one inside a category that is on. */
	offItems: string[];
	/** Turns the thing on again, and its category with it. Used when the reader picks it. */
	reveal: (group: string) => void;
	setAll: (on: boolean) => void;
	/** The markers that get a pin: categories and things that are switched off stay out. */
	shownMarkers: StageMarker[];
	stateOf: (cat: Category) => Shown;
	/** On: everything in it on. Off or some: everything on, or off when it was all on. */
	toggleCategory: (cat: Category) => void;
	/** Switches one thing. In a category that is off, it turns on alone. */
	toggleItem: (group: string) => void;
}

/**
 * The filter state of one map: which categories are off, and which things
 * inside a category that is on are off on their own.
 */
export function useMapFilters(
	stage: Stage,
	link: { off: Category[]; offItems?: string[] }
): MapFilters {
	const [hidden, setHidden] = useState<Category[]>(link.off);
	const [offItems, setOffItems] = useState<string[]>(() => {
		const known = new Set(stage.groups.map((group) => group.id));
		return (link.offItems ?? []).filter((id) => known.has(id));
	});

	const idsOf = (cat: Category): string[] =>
		stage.groups.filter((group) => group.cat === cat).map((group) => group.id);
	const catOf = (group: string): Category | undefined =>
		stage.groups.find((item) => item.id === group)?.cat;

	const stateOf = (cat: Category): Shown => {
		if (hidden.includes(cat)) {
			return "off";
		}
		const ids = idsOf(cat);
		return ids.some((id) => offItems.includes(id)) ? "some" : "on";
	};

	const toggleCategory = (cat: Category) => {
		const state = stateOf(cat);
		const ids = new Set(idsOf(cat));
		setOffItems(offItems.filter((id) => !ids.has(id)));
		if (state === "on") {
			setHidden([...hidden, cat]);
		} else {
			setHidden(hidden.filter((item) => item !== cat));
		}
	};

	const toggleItem = (group: string) => {
		const cat = catOf(group);
		if (!cat) {
			return;
		}
		const ids = idsOf(cat);
		if (hidden.includes(cat)) {
			setHidden(hidden.filter((item) => item !== cat));
			setOffItems([
				...offItems.filter((id) => !ids.includes(id)),
				...ids.filter((id) => id !== group),
			]);
			return;
		}
		const next = offItems.includes(group)
			? offItems.filter((id) => id !== group)
			: [...offItems, group];
		// The last thing switched off turns the whole category off.
		if (ids.every((id) => next.includes(id))) {
			setOffItems(next.filter((id) => !ids.includes(id)));
			setHidden([...hidden, cat]);
			return;
		}
		setOffItems(next);
	};

	const reveal = (group: string) => {
		const cat = catOf(group);
		if (cat && hidden.includes(cat)) {
			const ids = idsOf(cat);
			setHidden(hidden.filter((item) => item !== cat));
			setOffItems([
				...offItems.filter((id) => !ids.includes(id)),
				...ids.filter((id) => id !== group),
			]);
			return;
		}
		if (offItems.includes(group)) {
			setOffItems(offItems.filter((id) => id !== group));
		}
	};

	const setAll = (on: boolean) => {
		setOffItems([]);
		setHidden(on ? [] : [...CATEGORIES]);
	};

	const shownMarkers = useMemo(() => {
		if (offItems.length === 0) {
			return stage.markers;
		}
		const off = new Set(offItems);
		return stage.markers.filter((marker) => !off.has(marker.g));
	}, [offItems, stage.markers]);

	return {
		allOn: hidden.length === 0 && offItems.length === 0,
		hidden,
		offItems,
		reveal,
		setAll,
		shownMarkers,
		stateOf,
		toggleCategory,
		toggleItem,
	};
}
