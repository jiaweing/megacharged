import {
	type Breadcrumb,
	TRAIL_MAX,
	type TrailFields,
	type TrailStep,
} from "./client-trail";
import { isScreenPath, readPanelPath } from "./screen/panel-path";

/**
 * The tab's own memory of its last steps and what is open, for error reports
 * (lib/error-report.ts). It lives in memory only: a reload starts empty, and
 * nothing is sent unless something breaks.
 */

/** The record an address opens, as kind/slug. */
const recordOfPath = (path: string): string | undefined => {
	try {
		const route = readPanelPath(path);
		return route.view === "record" ? `${route.kind}/${route.slug}` : undefined;
	} catch {
		// An address with a broken % code names no record.
	}
};

export function createTrail(now: () => number = Date.now) {
	let steps: { at: number; step: TrailStep }[] = [];
	let open: Omit<TrailFields, "breadcrumbs"> = {};

	const add = (step: TrailStep) => {
		steps = [...steps, { at: now(), step }].slice(-TRAIL_MAX);
	};

	/** The record beside the map changed; undefined when it closed. */
	const recordOpened = (record: string | undefined) => {
		if (record && record !== open.record) {
			add({ at: record, step: "record" });
		}
		open = { ...open, record };
	};

	return {
		/** What is open and the steps so far, as a report carries them. */
		fields: (): TrailFields => {
			const time = now();
			return {
				...open,
				breadcrumbs: steps.map(
					({ at, step }): Breadcrumb => ({
						...step,
						ago: Math.max(0, Math.round((time - at) / 100) / 10),
					})
				),
			};
		},
		/**
		 * The map on screen and the layers it shows. Kept when the map screen
		 * goes away, because it also goes away when it breaks; the next page
		 * without a map clears it.
		 */
		mapShown: (map: string, layers: string[]) => {
			if (map !== open.map) {
				add({ at: map, step: "map" });
			}
			open = { ...open, layers, map };
		},
		/** The address changed. One that opens a record counts as that record. */
		pageOpened: (path: string) => {
			if (!isScreenPath(path)) {
				open = {};
			}
			const record = recordOfPath(path);
			if (!record) {
				add({ at: path, step: "page" });
			}
			recordOpened(record);
		},
		recordOpened,
		/**
		 * A search got its answer, or none (`results` undefined). Searches right
		 * after each other are one text being typed, so only the last is kept.
		 */
		searchRun: (chars: number, results?: number) => {
			if (steps.at(-1)?.step.step === "search") {
				steps = steps.slice(0, -1);
			}
			add({ chars, results, step: "search" });
		},
	};
}

/** This tab's trail. */
export const trail = createTrail();
