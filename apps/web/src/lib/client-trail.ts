/**
 * What an error report says about the moments before the error: the last
 * steps of the tab and what was open. Shared by the browser, which keeps it
 * (lib/trail.ts), and the route, which checks it. It names pages, maps and
 * records of the site only; of a search, how long the text was and how many
 * results came back, never the text.
 */

/** Steps kept and sent: the newest this many. */
export const TRAIL_MAX = 20;

/** Map layers one report names at most. */
const LAYERS_MAX = 32;

/** Steps that went somewhere; `at` says where. */
const PLACE_STEPS = ["page", "map", "record"] as const;
type PlaceStep = (typeof PLACE_STEPS)[number];

export type TrailStep =
	| {
			/** A page's path, a map's name in the address, or a record as kind/slug. */
			at: string;
			step: PlaceStep;
	  }
	| {
			/** Length of the text searched for. */
			chars: number;
			/** Absent when the search got no answer. */
			results?: number;
			step: "search";
	  };

export type Breadcrumb = TrailStep & {
	/** Seconds before the report. */
	ago: number;
};

export interface TrailFields {
	/** Oldest first. */
	breadcrumbs?: Breadcrumb[];
	/** Categories with pins or areas showing on the open map. */
	layers?: string[];
	/** The open map's name in the address, e.g. "cave" or "campaign:story". */
	map?: string;
	/** The open record as kind/slug. */
	record?: string;
}

const PLACE_SHAPE: Record<PlaceStep, RegExp> = {
	map: /^[A-Za-z0-9._:-]{1,80}$/,
	page: /^\/[A-Za-z0-9._~%/:-]{0,119}$/,
	record: /^[A-Za-z]{1,30}\/[A-Za-z0-9._~%-]{1,100}$/,
};
const LAYER_SHAPE = /^[A-Za-z]{1,30}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const shaped = (value: unknown, shape: RegExp): string | undefined =>
	typeof value === "string" && shape.test(value) ? value : undefined;

/** A count or a time up to a million; undefined for anything else. */
const amount = (value: unknown): number | undefined =>
	typeof value === "number" && value >= 0 && value <= 1_000_000
		? value
		: undefined;

const tidyStep = (value: unknown): Breadcrumb[] => {
	if (!isRecord(value)) {
		return [];
	}
	const ago = amount(value.ago);
	if (ago === undefined) {
		return [];
	}
	if (value.step === "search") {
		const chars = amount(value.chars);
		const results = amount(value.results);
		return chars === undefined ? [] : [{ ago, chars, results, step: "search" }];
	}
	const step = PLACE_STEPS.find((known) => known === value.step);
	const at = step && shaped(value.at, PLACE_SHAPE[step]);
	return step && at ? [{ ago, at, step }] : [];
};

/** A list with at least one entry, else undefined: a report has no empty lists. */
const filled = <T>(list: T[]): T[] | undefined =>
	list.length > 0 ? list : undefined;

/**
 * The trail fields of a report body. They only add to a report, so one that
 * is missing or odd is left out and the report still counts.
 */
export function tidyTrail(body: Record<string, unknown>): TrailFields {
	const steps = Array.isArray(body.breadcrumbs) ? body.breadcrumbs : [];
	const layers = Array.isArray(body.layers) ? body.layers : [];
	return {
		breadcrumbs: filled(steps.slice(-TRAIL_MAX).flatMap(tidyStep)),
		layers: filled(
			layers
				.slice(0, LAYERS_MAX)
				.flatMap((layer) => shaped(layer, LAYER_SHAPE) ?? [])
		),
		map: shaped(body.map, PLACE_SHAPE.map),
		record: shaped(body.record, PLACE_SHAPE.record),
	};
}
