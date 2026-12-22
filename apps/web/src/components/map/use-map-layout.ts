"use client";

import { useMemo } from "react";
import { type PlacedLabels, placeMapLabelsSteps } from "@/lib/map/label-items";
import { ZONE_NAME } from "@/lib/map/label-measure";
import { markPointsOf } from "@/lib/map/mark-points";
import { categoryType, type MarkerType, rankOf } from "@/lib/map/marker-types";
import { type Mark, marksAtLevel, pileUp } from "@/lib/map/marks";
import type {
	Category,
	StageGroup,
	StageMarker,
	StagePlace,
	StageZone,
} from "@/lib/map/model";
import type { Steps } from "@/lib/map/slice";
import type { ZoneLabelInput } from "@/lib/map/zone-labels";
import { zonePath } from "@/lib/map/zone-render";

import { useLabelMeasure } from "./use-label-measure";
import { useSliced } from "./use-sliced";

/** A zone with its outline at the current zoom level (none for a circle). */
export interface ShapedZone {
	marker: StageMarker;
	path?: string;
	shape: StageZone;
}

export interface MapLayoutInput {
	focus?: string;
	grouped: boolean;
	groups: readonly StageGroup[];
	hidden?: readonly Category[];
	level: number;
	markers: readonly StageMarker[];
	names: boolean;
	places?: readonly StagePlace[];
	selectedId?: string;
	zones: readonly StageZone[];
}

export interface MapLayout {
	byGroup: ReadonlyMap<string, StageGroup>;
	byId: ReadonlyMap<string, StageMarker>;
	labels: PlacedLabels;
	marks: Mark[];
	/** Zones to draw at this level, biggest first, so a small zone inside a big one stays on top. */
	shapes: ShapedZone[];
	/** Pin markers, zones left out. */
	spots: StageMarker[];
}

const NO_LABELS: PlacedLabels = {
	pins: new Map(),
	places: new Map(),
	zones: new Map(),
};

/** A finished placement and the marks it was made for. */
interface LabelRun {
	marks: readonly Mark[];
	placed: PlacedLabels;
}

const NO_RUN: LabelRun = { marks: [], placed: NO_LABELS };

/**
 * The names to draw with `marks`. While the placement for new marks is still
 * running, the last one stays, less the names of pins no longer drawn (a pin
 * that went into a stack, a filtered one), so no name floats without its pin.
 */
function labelsFor(run: LabelRun, marks: readonly Mark[]): PlacedLabels {
	if (run.marks === marks) {
		return run.placed;
	}
	const leads = new Set<string>();
	for (const mark of marks) {
		if (mark.kind !== "bubble") {
			leads.add(mark.lead);
		}
	}
	const pins: PlacedLabels["pins"] = new Map();
	for (const [id, spot] of run.placed.pins) {
		if (leads.has(id)) {
			pins.set(id, spot);
		}
	}
	return { ...run.placed, pins };
}

/**
 * Names of the User Timing measures of each run, for the browser's
 * performance tools. LABELS_MEASURE runs in slices: its duration is the CPU
 * time of all of them, its detail the longest slice (./use-sliced.ts).
 */
export const MARKS_MEASURE = "moco-map-marks";
export const PILES_MEASURE = "moco-map-piles";
export const LABELS_MEASURE = "moco-map-labels";

/**
 * Everything the map works out per zoom level: zone outlines, the marks
 * (pins, bubbles, stacks, piles) and where every name goes. Recomputed when
 * the level, the markers, the filters, the pick or the settings change, never
 * while panning or pinching inside a level; the piles only when the markers,
 * filters or pick change. Each run is recorded as a User Timing measure
 * (PILES_MEASURE, MARKS_MEASURE, LABELS_MEASURE).
 */
export function useMapLayout({
	focus,
	grouped,
	groups,
	hidden,
	level,
	markers,
	names,
	places,
	selectedId,
	zones,
}: MapLayoutInput): MapLayout {
	const measure = useLabelMeasure();

	const lookups = useMemo(() => {
		const byGroup = new Map(groups.map((group) => [group.id, group]));
		const byId = new Map(markers.map((marker) => [marker.id, marker]));
		const typeOf = (marker: StageMarker): MarkerType =>
			byGroup.get(marker.g)?.type ?? categoryType(marker.cat);
		return { byGroup, byId, typeOf };
	}, [groups, markers]);

	const { areas, spots } = useMemo(() => {
		const off = new Set(hidden);
		return {
			areas: markers.filter(
				(marker) => marker.z !== undefined && !off.has(marker.cat)
			),
			spots: markers.filter((marker) => marker.z === undefined),
		};
	}, [hidden, markers]);

	const shapes = useMemo(() => {
		const list: ShapedZone[] = [];
		for (const marker of areas) {
			const shape = marker.z === undefined ? undefined : zones[marker.z];
			if (!shape) {
				continue;
			}
			const path = shape.circle
				? undefined
				: zonePath(shape, Number.isFinite(level) ? level : 0);
			if (path !== "") {
				list.push({ marker, path, shape });
			}
		}
		return list.sort((a, b) => b.shape.room - a.shape.room);
	}, [areas, level, zones]);

	// Piles hold for every zoom: made when the markers, filters or pick change.
	const piled = useMemo(() => {
		const start = performance.now();
		const { keep, points } = markPointsOf(spots, {
			focus,
			hidden,
			selectedId,
			typeOf: lookups.typeOf,
		});
		const made = pileUp(points, { keep, selectedId });
		performance.measure(PILES_MEASURE, { start });
		return made;
	}, [focus, hidden, lookups, selectedId, spots]);

	const marks = useMemo(() => {
		const start = performance.now();
		// Before the map knows its size (the server's page and the hydration
		// pass) it draws no marks: the layout effect lays out the right ones
		// before the first paint. Drawing every pile there put 2,564 pins in
		// the home page's HTML on 11 Dec 2026 (2.5 MB, 1.3 s of blocking on a
		// phone), all replaced by bubbles a moment later.
		const laid = Number.isFinite(level)
			? marksAtLevel(piled, { grouped, level })
			: [];
		performance.measure(MARKS_MEASURE, { start });
		return laid;
	}, [grouped, level, piled]);

	// The names: placed a slice at a time (./use-sliced.ts), as on a story map
	// close up the pass is longer than a phone's frame.
	const labelJob = useMemo(() => {
		if (!(measure && Number.isFinite(level))) {
			return;
		}
		const zoneInputs: ZoneLabelInput[] = shapes.map(({ marker, shape }) => ({
			circle: shape.circle,
			id: marker.id,
			must:
				marker.id === selectedId || (focus !== undefined && marker.g === focus),
			rank: rankOf(lookups.typeOf(marker)),
			rings: shape.rings,
			room: shape.room,
			width: measure(marker.label, ZONE_NAME),
			x: marker.x,
			y: marker.y,
		}));
		const focused = new Set(
			focus === undefined
				? []
				: spots.filter((marker) => marker.g === focus).map((m) => m.id)
		);
		return function* labelSteps(): Steps<LabelRun> {
			const placed = yield* placeMapLabelsSteps({
				focus: focused,
				labelOf: (id) => lookups.byId.get(id)?.label ?? "",
				level,
				marks,
				measure,
				names,
				places,
				zones: zoneInputs,
			});
			return { marks, placed };
		};
	}, [
		focus,
		level,
		lookups,
		marks,
		measure,
		names,
		places,
		selectedId,
		shapes,
		spots,
	]);
	const run = useSliced(labelJob, NO_RUN, LABELS_MEASURE);
	const labels = useMemo(() => labelsFor(run, marks), [marks, run]);

	return {
		byGroup: lookups.byGroup,
		byId: lookups.byId,
		labels,
		marks,
		shapes,
		spots,
	};
}
