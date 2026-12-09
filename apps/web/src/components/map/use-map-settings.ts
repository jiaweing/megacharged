"use client";

import { useMemo, useSyncExternalStore } from "react";

import {
	DEFAULT_SETTINGS,
	foundKey,
	type MapSettings,
	parseFound,
	parseSettings,
} from "@/lib/map/found";
import type { Stage, StageMarker } from "@/lib/map/model";

/** A value the browser keeps for every map, shared by every open tab. */
function stored<T>(key: string, parse: (text: string | null) => T) {
	const listeners = new Set<() => void>();
	let cachedText: string | null | undefined;
	let cached = parse(null);

	const read = (): T => {
		let text: string | null = null;
		try {
			text = window.localStorage.getItem(key);
		} catch {
			// Storage is switched off; the choice lasts for this page only.
			return cached;
		}
		if (text !== cachedText) {
			cachedText = text;
			cached = parse(text);
		}
		return cached;
	};

	const write = (value: T, keep: boolean) => {
		cached = value;
		cachedText = keep ? JSON.stringify(value) : null;
		try {
			if (cachedText) {
				window.localStorage.setItem(key, cachedText);
			} else {
				window.localStorage.removeItem(key);
			}
		} catch {
			// Storage is switched off; the choice lasts for this page only.
		}
		for (const listener of listeners) {
			listener();
		}
	};

	const subscribe = (listener: () => void) => {
		listeners.add(listener);
		// Another tab changed it.
		const onStorage = (event: StorageEvent) => {
			if (event.key === key || event.key === null) {
				listener();
			}
		};
		window.addEventListener("storage", onStorage);
		return () => {
			listeners.delete(listener);
			window.removeEventListener("storage", onStorage);
		};
	};

	return { read, subscribe, write };
}

const settingsStore = stored("megacharged.map.settings", parseSettings);
const foundStore = stored("megacharged.map.found", parseFound);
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
		clearFound: () => foundStore.write([], false),
		found,
		foundEverywhere: marks.length,
		set: (key, on) => {
			const next = { ...settingsStore.read(), [key]: on };
			const usual = (
				Object.keys(DEFAULT_SETTINGS) as (keyof MapSettings)[]
			).every((name) => next[name] === DEFAULT_SETTINGS[name]);
			settingsStore.write(next, !usual);
		},
		settings,
		toggleFound: (marker) => {
			const key = foundKey(stage, marker);
			const all = foundStore.read();
			const next = all.includes(key)
				? all.filter((item) => item !== key)
				: [...all, key];
			foundStore.write(next, next.length > 0);
		},
	};
}
