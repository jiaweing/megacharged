import type { EntityKind } from "@mocodb/game-data/kinds";

import type { Stage } from "./model";

/**
 * Which markers of a map stand for a group or a database record, for flying
 * the map to them (StageHandle.flyTo in components/map/stage-model.ts). Pure.
 */

/** Ids of the markers of one group, in map order. */
export const markersOfGroup = (
	stage: Pick<Stage, "markers">,
	group: string
): string[] =>
	stage.markers.filter((marker) => marker.g === group).map((m) => m.id);

/** Ids of the markers of every group behind one database record, in map order. */
export function markersOfRecord(
	stage: Pick<Stage, "groups" | "markers">,
	record: { kind: EntityKind; slug: string }
): string[] {
	const groups = new Set(
		stage.groups
			.filter(
				(group) =>
					group.entry?.kind === record.kind && group.entry.slug === record.slug
			)
			.map((group) => group.id)
	);
	return stage.markers
		.filter((marker) => groups.has(marker.g))
		.map((marker) => marker.id);
}
