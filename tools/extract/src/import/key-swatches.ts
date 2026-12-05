import type { ZonePlacement } from "../map-zones";
import { decodePng } from "../png";
import type { ExtractedData, ExtractedMap } from "./load";

/**
 * Key swatches: level designers paint one or two tiles of every zone of a map
 * in an empty corner of its zones layer, far from the ground players walk on,
 * like a colour key (for example the column of 17 zones at x 0 to 2 of the
 * campaign map c01_m04). The game never meets a player there, so such paint
 * is not a spawn place.
 *
 * Rule: a zone placement is a key swatch when it covers at most
 * SWATCH_MAX_TILES tiles and every one of its tiles is at least
 * SWATCH_MIN_GROUND_DISTANCE tiles (steps to any of the 8 neighbours) from the
 * nearest ground tile of the map's layout. In 14.4.0 the swatches are 24 or
 * more tiles from the ground and the real spawn zones painted into walls
 * (ambushes) at most 8, so 16 parts them with room on both sides.
 */
export const SWATCH_MAX_TILES = 2;
export const SWATCH_MIN_GROUND_DISTANCE = 16;

/** Which tiles of a map are ground (walkable or passage), from its layout image. */
export interface GroundGrid {
	/** 1 for ground, 0 for blocked; row major. */
	ground: Uint8Array;
	height: number;
	width: number;
}

const ALPHA = 3;
const RGBA = 4;

/**
 * Reads the ground from the layout PNG that run.ts draws (map-render.ts):
 * blocked tiles are transparent, every other tile is opaque. Undefined when
 * the image does not have the map's size.
 */
export function groundFromLayout(
	png: Uint8Array,
	width: number,
	height: number,
	tilePixels: number
): GroundGrid | undefined {
	const image = decodePng(png);
	if (
		image.width !== width * tilePixels ||
		image.height !== height * tilePixels
	) {
		return;
	}
	const ground = new Uint8Array(width * height);
	const centre = Math.floor(tilePixels / 2);
	for (let y = 0; y < height; y += 1) {
		for (let x = 0; x < width; x += 1) {
			const pixel =
				(y * tilePixels + centre) * image.width + x * tilePixels + centre;
			ground[y * width + x] =
				(image.rgba[pixel * RGBA + ALPHA] as number) > 0 ? 1 : 0;
		}
	}
	return { ground, height, width };
}

/**
 * Steps (to any of the 8 neighbours) from every tile to the nearest ground
 * tile; -1 everywhere when the map has no ground at all.
 */
export function groundDistances(grid: GroundGrid): Int32Array {
	const { width, height } = grid;
	const distance = new Int32Array(width * height).fill(-1);
	const queue: number[] = [];
	grid.ground.forEach((isGround, index) => {
		if (isGround) {
			distance[index] = 0;
			queue.push(index);
		}
	});
	// Breadth first: the array iterator also visits the tiles pushed on the way.
	for (const at of queue) {
		const x = at % width;
		const y = Math.floor(at / width);
		for (let dy = -1; dy <= 1; dy += 1) {
			for (let dx = -1; dx <= 1; dx += 1) {
				const nx = x + dx;
				const ny = y + dy;
				const next = ny * width + nx;
				const inside = nx >= 0 && ny >= 0 && nx < width && ny < height;
				if (inside && distance[next] === -1) {
					distance[next] = (distance[at] as number) + 1;
					queue.push(next);
				}
			}
		}
	}
	return distance;
}

/** True when the placement is small and far from the ground (see the rule above). */
export function isKeySwatch(
	placement: ZonePlacement,
	width: number,
	distance: Int32Array
): boolean {
	if (placement.tiles > SWATCH_MAX_TILES) {
		return false;
	}
	// A placement of one or two tiles fills its bounding box (4-connected).
	for (let y = placement.minY; y <= placement.maxY; y += 1) {
		for (let x = placement.minX; x <= placement.maxX; x += 1) {
			const steps = distance[y * width + x];
			if (steps === undefined || steps < SWATCH_MIN_GROUND_DISTANCE) {
				return false;
			}
		}
	}
	return true;
}

/** What to do with the zone placements of one map that are key swatches. */
export interface SwatchPlan {
	/** Swatches of a zone that also has real paint on the map (or a swatch before it): no marker at all. */
	drop: Set<number>;
	/** The first swatch of a zone with no real paint: listed, but without a map position. */
	unplaced: Set<number>;
}

const EMPTY_PLAN: SwatchPlan = { drop: new Set(), unplaced: new Set() };

/**
 * Finds the key swatches among the zone placements of a map (by index into
 * `map.zones`). Without a layout image of the map's size nothing is a swatch.
 */
export function planKeySwatches(
	data: ExtractedData,
	map: ExtractedMap
): SwatchPlan {
	const small = map.zones.some((zone) => zone.tiles <= SWATCH_MAX_TILES);
	const png = small ? data.mapImage(map.name) : undefined;
	const grid = png
		? groundFromLayout(png, map.width, map.height, data.manifest.mapTilePixels)
		: undefined;
	if (!grid) {
		return EMPTY_PLAN;
	}
	const distance = groundDistances(grid);
	const swatches = new Set<number>();
	const painted = new Set<string>();
	map.zones.forEach((placement, index) => {
		if (isKeySwatch(placement, map.width, distance)) {
			swatches.add(index);
		} else {
			painted.add(placement.zone);
		}
	});
	const plan: SwatchPlan = { drop: new Set(), unplaced: new Set() };
	for (const index of swatches) {
		const zone = map.zones[index]?.zone ?? "";
		// One unplaced marker per zone, even when its key has two swatches.
		const listed = painted.has(zone);
		(listed ? plan.drop : plan.unplaced).add(index);
		painted.add(zone);
	}
	return plan;
}
