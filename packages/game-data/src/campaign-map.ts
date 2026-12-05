import type { CampaignAreaPlacement } from "./entity";

/**
 * The campaign map: every area of a campaign on one map, in tiles, with the
 * same convention as an area map (x to the right, y down, from the top left
 * corner). See tools/extract/README.md, "Campaign map".
 *
 * The campaign layout (worlds json) counts y upwards: `worldX`, `worldY` is
 * the bottom left corner of an area, and the area's map rows run down from
 * its top. So an area's top left corner on the campaign map is
 * (worldX - left, top - (worldY + map height)), where `left` is the smallest
 * worldX and `top` the largest worldY + map height of the campaign, and a
 * marker at (x, y) on the area's map sits at that corner plus (x, y).
 * The map's own size counts, not the placement's: the placement of c01_m03b
 * says 82 tiles high, its map is 100 (14.4.0).
 */

/** An area of the campaign with the size of its map in tiles. */
export interface PlacedArea {
	mapHeight: number;
	mapWidth: number;
	placement: Pick<CampaignAreaPlacement, "worldX" | "worldY">;
}

/** The campaign map's extent in layout tiles (y up) and its size. */
export interface CampaignFrame {
	height: number;
	/** Smallest worldX of the campaign's areas. */
	left: number;
	/** Largest worldY + map height of the campaign's areas. */
	top: number;
	width: number;
}

/** Where an area's map lies on the campaign map, in tiles, y down. */
export interface CampaignPlace {
	height: number;
	width: number;
	x: number;
	y: number;
}

/** The frame around the given areas; undefined when there are none. */
export function campaignFrame(
	areas: readonly PlacedArea[]
): CampaignFrame | undefined {
	if (areas.length === 0) {
		return;
	}
	const left = Math.min(...areas.map((a) => a.placement.worldX));
	const right = Math.max(...areas.map((a) => a.placement.worldX + a.mapWidth));
	const bottom = Math.min(...areas.map((a) => a.placement.worldY));
	const top = Math.max(...areas.map((a) => a.placement.worldY + a.mapHeight));
	return { height: top - bottom, left, top, width: right - left };
}

/** The area's map on the campaign map: its top left corner and size. */
export const campaignPlace = (
	area: PlacedArea,
	frame: CampaignFrame
): CampaignPlace => ({
	height: area.mapHeight,
	width: area.mapWidth,
	x: area.placement.worldX - frame.left,
	y: frame.top - (area.placement.worldY + area.mapHeight),
});

/** A point of an area's map (a marker's x and y) on the campaign map. */
export const toCampaignPoint = (
	point: { x: number; y: number },
	place: CampaignPlace
): { x: number; y: number } => ({ x: place.x + point.x, y: place.y + point.y });
