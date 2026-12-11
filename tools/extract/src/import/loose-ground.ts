import { decodePng, encodePng } from "../png";
import { groundFromLayout } from "./key-swatches";
import type { ExtractedMap } from "./load";

/**
 * Loose ground: a piece of a map's walkable ground that touches no other
 * ground and that the game puts nothing on. Example from 14.4.0: Landing
 * Zone (c01_m01) has a 3 by 19 tile strip at x 36 to 39, y 73 to 92 with no
 * zone, no prefab and no marker on it, apart from the rest of its ground. A
 * player never stands there, so the site does not draw it.
 *
 * Rule: the ground splits into pieces of tiles that touch, diagonals
 * included. The largest piece always stays. Any other piece stays when a zone
 * placement's box covers one of its tiles, or a prefab or a marker layer
 * point sits on one, or when it has more than LOOSE_MAX_SHARE of the largest
 * piece's tiles; the rest is loose and becomes blocked (transparent).
 *
 * The share keeps whole rooms that the game fills in by script. Measured on
 * every map of 14.4.0 with nothing on them: 311 pieces, half of them 6 tiles
 * or fewer; the Landing Zone strip is 57 tiles, 2.9% of its main piece, and
 * the rooms of w03_dg19_furnace_tail_mapgen are 6.5% to 18%.
 */
export const LOOSE_MAX_SHARE = 0.05;

export type MapContent = Pick<
	ExtractedMap,
	"height" | "markerLayers" | "prefabs" | "width" | "zones"
>;

const RGBA = 4;

/** The tiles that touch tile `at`, diagonals included, inside the map. */
function neighbours(at: number, width: number, height: number): number[] {
	const x = at % width;
	const y = Math.floor(at / width);
	const out: number[] = [];
	for (
		let ny = Math.max(0, y - 1);
		ny <= Math.min(height - 1, y + 1);
		ny += 1
	) {
		for (
			let nx = Math.max(0, x - 1);
			nx <= Math.min(width - 1, x + 1);
			nx += 1
		) {
			out.push(ny * width + nx);
		}
	}
	return out;
}

/** Piece number of each ground tile (0 for blocked), and the tile count of each piece by number. */
function groundPieces(
	ground: Uint8Array,
	width: number,
	height: number
): { piece: Int32Array; sizes: number[] } {
	const piece = new Int32Array(width * height);
	const sizes = [0];
	for (let start = 0; start < ground.length; start += 1) {
		if (!ground[start] || piece[start]) {
			continue;
		}
		const id = sizes.length;
		piece[start] = id;
		const queue = [start];
		// Breadth first: the array iterator also visits the tiles pushed on the way.
		for (const at of queue) {
			for (const next of neighbours(at, width, height)) {
				if (ground[next] && !piece[next]) {
					piece[next] = id;
					queue.push(next);
				}
			}
		}
		sizes.push(queue.length);
	}
	return { piece, sizes };
}

/** Pieces the game puts something on. */
function heldPieces(map: MapContent, piece: Int32Array): Set<number> {
	const held = new Set<number>();
	const hold = (x: number, y: number) => {
		const tx = Math.floor(x);
		const ty = Math.floor(y);
		if (tx >= 0 && ty >= 0 && tx < map.width && ty < map.height) {
			const id = piece[ty * map.width + tx] as number;
			if (id) {
				held.add(id);
			}
		}
	};
	for (const zone of map.zones) {
		for (let y = zone.minY; y <= zone.maxY; y += 1) {
			for (let x = zone.minX; x <= zone.maxX; x += 1) {
				hold(x, y);
			}
		}
	}
	for (const prefab of map.prefabs) {
		hold(prefab.x, prefab.y);
	}
	for (const layer of map.markerLayers) {
		for (const point of layer.points) {
			hold(point.x, point.y);
		}
	}
	return held;
}

/**
 * The loose tiles of a ground grid (1 loose, 0 not, width by height tiles),
 * or undefined when no tile is loose.
 */
export function looseTiles(
	ground: Uint8Array,
	map: MapContent
): Uint8Array | undefined {
	const { piece, sizes } = groundPieces(ground, map.width, map.height);
	if (sizes.length <= 2) {
		return;
	}
	let largest = 1;
	sizes.forEach((size, id) => {
		if (size > (sizes[largest] as number)) {
			largest = id;
		}
	});
	const held = heldPieces(map, piece);
	const most = (sizes[largest] as number) * LOOSE_MAX_SHARE;
	const loose = (id: number) =>
		id > 0 && id !== largest && !held.has(id) && (sizes[id] as number) <= most;
	if (!sizes.some((_size, id) => loose(id))) {
		return;
	}
	return Uint8Array.from(piece, (id) => (loose(id) ? 1 : 0));
}

/**
 * The map's layout image (map-render.ts) without its loose ground; the same
 * bytes when nothing is loose or the image does not have the map's size.
 */
export function withoutLooseGround(
	png: Uint8Array,
	map: MapContent,
	tilePixels: number
): Uint8Array {
	const grid = groundFromLayout(png, map.width, map.height, tilePixels);
	const loose = grid ? looseTiles(grid.ground, map) : undefined;
	if (!loose) {
		return png;
	}
	const image = decodePng(png);
	const rgba = new Uint8Array(image.rgba);
	loose.forEach((isLoose, index) => {
		if (!isLoose) {
			return;
		}
		const tx = index % map.width;
		const ty = Math.floor(index / map.width);
		for (let py = 0; py < tilePixels; py += 1) {
			const row = (ty * tilePixels + py) * image.width;
			const from = (row + tx * tilePixels) * RGBA;
			rgba.fill(0, from, from + tilePixels * RGBA);
		}
	});
	return encodePng(image.width, image.height, rgba);
}
