"use client";

import { useMemo } from "react";
import { type PlacedLabels, placeMapLabels } from "@/lib/map/label-items";
import { ZONE_NAME } from "@/lib/map/label-measure";
import { categoryType, type MarkerType, rankOf } from "@/lib/map/marker-types";
import { layoutMarks, type Mark, type MarkPoint } from "@/lib/map/marks";
import type {
	Category,
	StageGroup,
	StageMarker,
	StagePlace,
	StageZone,
} from "@/lib/map/model";
import type { ZoneLabelInput } from "@/lib/map/zone-labels";
import { zonePath } from "@/lib/map/zone-render";
import { MAX_ZOOM_LEVEL } from "@/lib/map/zoom-level";

import { useLabelMeasure } from "./use-label-measure";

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

/** Names of the User Timing measures of each run, for the browser's performance tools. */
export const MARKS_MEASURE = "moco-map-marks";
export const LABELS_MEASURE = "moco-map-labels";

/**
 * Everything the map works out per zoom level: zone outlines, the marks
 * (pins, bubbles, stacks, piles) and where every name goes. Recomputed when
 * the level, the markers, the filters, the pick or the settings change, never
 * while panning or pinching inside a level. Each run is recorded as a User
 * Timing measure (MARKS_MEASURE, LABELS_MEASURE).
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

	const marks = useMemo(() => {
		const start = performance.now();
		const off = new Set(hidden);
		const points: MarkPoint[] = [];
		const keep = new Set<string>();
		for (const marker of spots) {
			if (off.has(marker.cat) && marker.id !== selectedId) {
				continue;
			}
			if (focus !== undefined && marker.g === focus) {
				keep.add(marker.id);
			}
			points.push({
				cat: marker.cat,
				id: marker.id,
				type: lookups.typeOf(marker),
				x: marker.x,
				y: marker.y,
			});
		}
		// Before the map knows its size (the server's page), only the piles.
		const laid = Number.isFinite(level)
			? layoutMarks(points, { grouped, keep, level, selectedId })
			: layoutMarks(points, {
					grouped: false,
					keep,
					level: MAX_ZOOM_LEVEL,
					selectedId,
				});
		performance.measure(MARKS_MEASURE, { start });
		return laid;
	}, [focus, grouped, hidden, level, lookups, selectedId, spots]);

	const labels = useMemo(() => {
		if (!Number.isFinite(level)) {
			return NO_LABELS;
		}
		const start = performance.now();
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
		const placed = placeMapLabels({
			focus: focused,
			labelOf: (id) => lookups.byId.get(id)?.label ?? "",
			level,
			marks,
			measure,
			names,
			places,
			zones: zoneInputs,
		});
		performance.measure(LABELS_MEASURE, { start });
		return placed;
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

	return {
		byGroup: lookups.byGroup,
		byId: lookups.byId,
		labels,
		marks,
		shapes,
		spots,
	};
}
