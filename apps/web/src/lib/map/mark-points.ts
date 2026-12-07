import type { MarkerType } from "./marker-types";
import type { MarkPoint } from "./marks";
import type { Category, StageMarker } from "./model";

/**
 * The pins the marks of a zoom level are made from (./marks.ts): the pin
 * markers left after the category filters, with their type. A marker the
 * filters hide is in no stack, bubble or pile, so every "+N" counts only what
 * is shown; the picked marker stays even when its category is off. Markers
 * the reader hid as found never reach this (components/map/map-app.tsx
 * leaves them out of the stage's markers). Pure.
 */

export interface MarkPointOptions {
	/** Group id picked out in the panel: its markers keep their own pins. */
	focus?: string;
	/** Categories switched off in the panel. */
	hidden?: readonly Category[];
	selectedId?: string;
	typeOf: (marker: StageMarker) => MarkerType;
}

export interface MarkPoints {
	/** Markers that never merge: the picked out group's. */
	keep: Set<string>;
	points: MarkPoint[];
}

export function markPointsOf(
	spots: readonly StageMarker[],
	{ focus, hidden, selectedId, typeOf }: MarkPointOptions
): MarkPoints {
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
			type: typeOf(marker),
			x: marker.x,
			y: marker.y,
		});
	}
	return { keep, points };
}
