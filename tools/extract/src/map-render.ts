import { type MapBin, tileBlocked, tileEdge, tilePassage } from "./map-bin";
import { encodePng } from "./png";

/** Pixels per map tile in the rendered layout image. */
export const TILE_PIXELS = 4;

type Rgba = readonly [number, number, number, number];

const WALKABLE: Rgba = [143, 179, 121, 255];
const WALKABLE_EDGE: Rgba = [112, 148, 96, 255];
const PASSAGE: Rgba = [96, 140, 196, 255];
const BLOCKED: Rgba = [0, 0, 0, 0];

const tileColor = (map: MapBin, index: number): Rgba => {
	if (tilePassage(map, index)) {
		return PASSAGE;
	}
	if (tileBlocked(map, index)) {
		return BLOCKED;
	}
	return tileEdge(map, index) ? WALKABLE_EDGE : WALKABLE;
};

/**
 * Draws the walkable layout of a map from its tile flags: walkable ground,
 * ground at an edge, connector tiles (bit 37) and transparent blocked tiles.
 */
export function renderMapLayout(map: MapBin): Uint8Array {
	const width = map.width * TILE_PIXELS;
	const height = map.height * TILE_PIXELS;
	const rgba = new Uint8Array(width * height * 4);
	for (let ty = 0; ty < map.height; ty += 1) {
		for (let tx = 0; tx < map.width; tx += 1) {
			const color = tileColor(map, ty * map.width + tx);
			for (let py = 0; py < TILE_PIXELS; py += 1) {
				const row = (ty * TILE_PIXELS + py) * width;
				for (let px = 0; px < TILE_PIXELS; px += 1) {
					rgba.set(color, (row + tx * TILE_PIXELS + px) * 4);
				}
			}
		}
	}
	return encodePng(width, height, rgba);
}
