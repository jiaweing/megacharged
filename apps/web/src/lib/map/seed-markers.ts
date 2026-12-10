import type { LinkState, Stage, StageMarker } from "./model";

/**
 * A map's markers are most of its page: about 540 KB of the 720 KB the home
 * page carried. The page keeps only what its first view needs (the marker
 * the address picks and the markers of the group it focuses), and the rest
 * comes from /api/map/markers right after (components/map/use-stage-markers.ts).
 * Pure.
 */

/** The markers the first view of `link` needs: its picked marker and its focused group. */
export const seedMarkers = (
	stage: Pick<Stage, "markers">,
	link: Pick<LinkState, "focus" | "marker">
): StageMarker[] =>
	link.focus || link.marker
		? stage.markers.filter(
				(marker) => marker.id === link.marker || marker.g === link.focus
			)
		: [];

/**
 * A short fingerprint of the stage the markers belong to. Markers point into
 * the stage's fact sheets, zones and places by index, so markers from a
 * newer import must never be laid on an older page.
 */
export const stageSig = (
	stage: Pick<Stage, "facts" | "groups" | "markers" | "places" | "zones">
): string =>
	[
		stage.facts.length,
		stage.zones.length,
		stage.groups.length,
		stage.places?.length ?? 0,
		stage.markers.length,
	].join(".");
