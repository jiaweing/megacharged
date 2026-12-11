import type { CampaignAreaGround } from "@mocodb/game-data/entity";
import { TileShape } from "@mocodb/game-data/geometry/outline";

import type { MapSize } from "./campaign-layout";
import { groundFromLayout } from "./key-swatches";
import type { ExtractedData, ExtractedMap } from "./load";
import { withoutLooseGround } from "./loose-ground";
import { storedShape } from "./zone-shape";

/**
 * The ground of a campaign area as one shape: every tile its map's tile grid
 * lets a player walk on or pass through, as the extract's layout image draws
 * it (map-render.ts: ground, ground at an edge and connector tiles opaque,
 * blocked tiles transparent). The outline is traced on the tile grid
 * (geometry/outline.ts), so it follows the ground tile for tile, and the label
 * point is the inside point furthest from its edge (geometry/polylabel.ts).
 * Loose ground (./loose-ground.ts) is left out.
 * Undefined when the map has no layout image of its size, or no ground.
 */
export function areaGround(
	data: ExtractedData,
	map: ExtractedMap,
	size: MapSize
): CampaignAreaGround | undefined {
	const image = data.mapImage(map.name);
	const png = image
		? withoutLooseGround(image, map, data.manifest.mapTilePixels)
		: undefined;
	const grid = png
		? groundFromLayout(
				png,
				size.width,
				size.height,
				data.manifest.mapTilePixels
			)
		: undefined;
	if (!grid) {
		return;
	}
	const tiles = new TileShape();
	for (let y = 0; y < grid.height; y += 1) {
		for (let x = 0; x < grid.width; x += 1) {
			if (grid.ground[y * grid.width + x]) {
				tiles.addTile(x, y);
			}
		}
	}
	const shape = tiles.empty ? undefined : storedShape(tiles.outline());
	return shape
		? {
				label: shape.center,
				rings: shape.rings,
				room: shape.room,
				tiles: shape.tiles,
			}
		: undefined;
}
