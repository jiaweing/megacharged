import type { CampaignAreaPlacement } from "@mocodb/game-data/entity";

import type { WorldFile } from "./load";

/** One `openAreas` entry of a campaign's worlds json file. */
export type CampaignOpenArea = NonNullable<WorldFile["openAreas"]>[number];

/** Size of an area's own map, in tiles. */
export interface MapSize {
	height: number;
	width: number;
}

/**
 * Where an area sits on its campaign's layout, in the axes of an area map.
 *
 * The worlds json gives each campaign area `worldX`, `worldY`, `width` and
 * `height`. The layout counts y UPWARDS and `worldX, worldY` is the area's
 * BOTTOM left corner. The area's own map size counts, not the `width` and
 * `height` beside the position: they can be stale (14.4.0: c01_m03b says 52x82,
 * its map is 52x100, and only 100 puts its teleport gates next to those of
 * c01_m03 and c01_m04).
 *
 * The placement written here is the area's TOP left corner with y counting
 * DOWN, as on an area map: `worldY` = -(raw worldY + map height). So a marker at
 * `x, y` of the area map sits at `worldX + x, worldY + y` on the campaign map,
 * and `width`, `height` equal the area map's size (scale 1). Without a map the
 * raw size is all there is and is used instead.
 */
export function campaignPlacement(
	area: CampaignOpenArea,
	map: MapSize | undefined
): CampaignAreaPlacement {
	const width = map?.width ?? area.width;
	const height = map?.height ?? area.height;
	return {
		area: { key: area.scene, kind: "area" },
		code: area.code,
		height,
		width,
		worldX: area.worldX,
		// 0 - n, not -n, so a corner on the axis is 0 and not -0.
		worldY: 0 - (area.worldY + height),
	};
}
