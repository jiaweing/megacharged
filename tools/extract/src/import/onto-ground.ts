import type { MapMarker } from "@mocodb/game-data/entity";
import { type GroundGrid, groundFromLayout } from "./key-swatches";
import type { ExtractedData, ExtractedMap } from "./load";
import { looseTiles } from "./loose-ground";

/**
 * Pins on the ground: a marker whose spot is on a blocked tile (a wall, a
 * cliff, water) or off the map is drawn on the nearest ground tile of the map
 * instead, so no pin floats outside the map picture.
 *
 * Why: level designers paint ambush zones (zones.csv `IsAmbush`) into the
 * walls round the ground; the monster waits there and comes onto the ground
 * when a player is near. Measured on every map of 14.4.0: 4,594 of 11,740
 * ambush placements sit off the ground, 4,396 of them 1 to 3 tiles away, the
 * rest up to 8 on released maps (Drog of Cave Of Spirits, zone W01_OA3_Ambush,
 * 8 tiles above the cave). Other zones are off the ground in 1,936 of 39,481
 * placements, nearly all on test and placeholder maps. The map picture draws
 * only the ground (blocked tiles are transparent), so a pin in a wall showed
 * outside the map.
 *
 * Rule: when the tile under a placed marker is not ground, the marker moves to
 * the middle of the ground tile nearest its spot (straight-line distance; on a
 * tie the topmost, then the leftmost). Its zone, bounds and outline keep the
 * painted tiles. Ground is the opaque tiles of the layout image less loose
 * ground (./loose-ground.ts), the same picture the site draws. Unplaced key
 * swatches (./key-swatches.ts) and maps with no ground or no layout image of
 * their size stay as they are.
 */

/** The ground of a map as the site draws it, or undefined without a layout image of its size. */
export function drawnGround(
	data: ExtractedData,
	map: ExtractedMap
): GroundGrid | undefined {
	const png = data.mapImage(map.name);
	const grid = png
		? groundFromLayout(png, map.width, map.height, data.manifest.mapTilePixels)
		: undefined;
	if (!grid) {
		return;
	}
	// The same tiles withoutLooseGround clears from the picture the site draws.
	const loose = looseTiles(grid.ground, map);
	if (loose) {
		grid.ground = grid.ground.map((isGround, index) =>
			loose[index] ? 0 : isGround
		);
	}
	return grid;
}

/** Middle of the ground tile nearest `spot`, or undefined when the spot is on ground or the map has none. */
export function nearestGround(
	grid: GroundGrid,
	spot: { x: number; y: number }
): { x: number; y: number } | undefined {
	const { ground, height, width } = grid;
	const isGround = (x: number, y: number): boolean =>
		x >= 0 && y >= 0 && x < width && y < height && ground[y * width + x] === 1;
	const tx = Math.floor(spot.x);
	const ty = Math.floor(spot.y);
	if (isGround(tx, ty)) {
		return;
	}
	let best: { x: number; y: number } | undefined;
	let bestSquared = Number.POSITIVE_INFINITY;
	const consider = (x: number, y: number) => {
		if (!isGround(x, y)) {
			return;
		}
		const squared = (x + 0.5 - spot.x) ** 2 + (y + 0.5 - spot.y) ** 2;
		const better =
			squared < bestSquared ||
			(squared === bestSquared &&
				best !== undefined &&
				(y + 0.5 < best.y || (y + 0.5 === best.y && x + 0.5 < best.x)));
		if (better) {
			bestSquared = squared;
			best = { x: x + 0.5, y: y + 0.5 };
		}
	};
	// Rings far enough out to reach every tile of the map, also from a spot off it.
	const reach = Math.max(tx, width - 1 - tx, ty, height - 1 - ty);
	// Ring r holds the tiles r steps from the spot's tile; the middle of any of
	// them is at least r - 0.5 from the spot, so the search stops once that
	// is further than the best found.
	for (let r = 1; r <= reach && (r - 0.5) ** 2 <= bestSquared; r += 1) {
		for (let x = tx - r; x <= tx + r; x += 1) {
			consider(x, ty - r);
			consider(x, ty + r);
		}
		for (let y = ty - r + 1; y <= ty + r - 1; y += 1) {
			consider(tx - r, y);
			consider(tx + r, y);
		}
	}
	return best;
}

/** Moves every placed marker that is off the ground onto the nearest ground tile (the rule above). */
export function pinsOnGround(
	markers: MapMarker[],
	grid: GroundGrid | undefined
): void {
	if (!grid) {
		return;
	}
	for (const marker of markers) {
		if (marker.unplaced) {
			continue;
		}
		const spot = nearestGround(grid, marker);
		if (spot) {
			marker.x = spot.x;
			marker.y = spot.y;
		}
	}
}
