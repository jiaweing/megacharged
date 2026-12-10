"use client";

import { useMemo, useSyncExternalStore } from "react";
import { localStore } from "@/lib/local-store";
import {
	DEFAULT_SETTINGS,
	foundKey,
	type MapSettings,
	parseFound,
	parseSettings,
} from "@/lib/map/found";
import type { Stage, StageMarker } from "@/lib/map/model";

const sameAsUsual = (settings: MapSettings) =>
	(Object.keys(DEFAULT_SETTINGS) as (keyof MapSettings)[]).every(
		(name) => settings[name] === DEFAULT_SETTINGS[name]
	);

const settingsStore = localStore({
	formerKeys: ["megacharged.map.settings"],
	keep: (settings: MapSettings) => !sameAsUsual(settings),
	name: "map.settings",
	parse: parseSettings,
	version: 1,
});
const foundStore = localStore({
	formerKeys: ["megacharged.map.found"],
	keep: (marks: string[]) => marks.length > 0,
	name: "map.found",
	parse: parseFound,
	version: 1,
});
const NOTHING_FOUND: string[] = [];

export interface MapOptions {
	/** Forgets every found mark, on every map. */
	clearFound: () => void;
	/** Markers of this map the reader marked found, by marker id. */
	found: ReadonlySet<string>;
	/** Found marks on every map together. */
	foundEverywhere: number;
	set: (key: keyof MapSettings, on: boolean) => void;
	settings: MapSettings;
	toggleFound: (marker: StageMarker) => void;
}

/**
 * How the reader wants pins drawn, and which markers they have found. Both are
 * global: one choice for every marker type on every area, rift and campaign
 * map, kept in the browser.
 */
export function useMapSettings(stage: Stage): MapOptions {
	const settings = useSyncExternalStore(
		settingsStore.subscribe,
		settingsStore.read,
		() => DEFAULT_SETTINGS
	);
	const marks = useSyncExternalStore(
		foundStore.subscribe,
		foundStore.read,
		() => NOTHING_FOUND
	);

	const found = useMemo(() => {
		if (marks.length === 0) {
			return new Set<string>();
		}
		const known = new Set(marks);
		return new Set(
			stage.markers
				.filter((marker) => known.has(foundKey(stage, marker)))
				.map((marker) => marker.id)
		);
	}, [marks, stage]);

	return {
		clearFound: () => foundStore.write([]),
		found,
		foundEverywhere: marks.length,
		set: (key, on) =>
			settingsStore.write({ ...settingsStore.read(), [key]: on }),
		settings,
		toggleFound: (marker) => {
			const key = foundKey(stage, marker);
			const all = foundStore.read();
			const next = all.includes(key)
				? all.filter((item) => item !== key)
				: [...all, key];
			foundStore.write(next);
		},
	};
}
