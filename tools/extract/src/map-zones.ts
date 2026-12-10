import { TileShape } from "@mocodb/game-data/geometry/outline";
import type { Ring } from "@mocodb/game-data/geometry/ring";

import { type MapBin, tileZone } from "./map-bin";

/** One painted area of a single spawn zone on the tile grid. */
export interface ZonePlacement {
	maxX: number;
	maxY: number;
	/** Bounding box in tiles. */
	minX: number;
	minY: number;
	/**
	 * Outline of the painted tiles in tiles (outer rings and holes, even-odd).
	 * Absent in maps extracted before outlines were traced.
	 */
	outline?: Ring[];
	tiles: number;
	/** Centre of the area in tiles. */
	x: number;
	y: number;
	zone: string;
}

const NEIGHBOURS = [
	[1, 0],
	[-1, 0],
	[0, 1],
	[0, -1],
] as const;

interface Grid {
	height: number;
	seen: Uint8Array;
	width: number;
	zoneOf: Uint8Array;
}

/** Tile indexes next to `index` that belong to `zone` and were not visited yet. */
function unseenNeighbours(grid: Grid, index: number, zone: number): number[] {
	const x = index % grid.width;
	const y = Math.floor(index / grid.width);
	const out: number[] = [];
	for (const [dx, dy] of NEIGHBOURS) {
		const nx = x + dx;
		const ny = y + dy;
		const inside = nx >= 0 && ny >= 0 && nx < grid.width && ny < grid.height;
		const next = ny * grid.width + nx;
		if (inside && !grid.seen[next] && grid.zoneOf[next] === zone) {
			out.push(next);
		}
	}
	return out;
}

/** Flood fills the 4-connected area of one zone from `start` and measures it. */
function fillArea(
	grid: Grid,
	start: number,
	zone: number
): Omit<ZonePlacement, "zone"> {
	const stack = [start];
	grid.seen[start] = 1;
	let tiles = 0;
	let sumX = 0;
	let sumY = 0;
	let minX = grid.width;
	let minY = grid.height;
	let maxX = 0;
	let maxY = 0;
	const shape = new TileShape();
	while (stack.length > 0) {
		const index = stack.pop() as number;
		const x = index % grid.width;
		const y = Math.floor(index / grid.width);
		shape.addTile(x, y);
		tiles += 1;
		sumX += x;
		sumY += y;
		minX = Math.min(minX, x);
		minY = Math.min(minY, y);
		maxX = Math.max(maxX, x);
		maxY = Math.max(maxY, y);
		for (const next of unseenNeighbours(grid, index, zone)) {
			grid.seen[next] = 1;
			stack.push(next);
		}
	}
	return {
		maxX,
		maxY,
		minX,
		minY,
		outline: shape.outline(),
		tiles,
		x: sumX / tiles + 0.5,
		y: sumY / tiles + 0.5,
	};
}

/** Groups tiles of the same zone into 4-connected areas. */
export function zonePlacements(map: MapBin): ZonePlacement[] {
	const { width, height } = map;
	const zoneOf = new Uint8Array(width * height);
	for (let i = 0; i < zoneOf.length; i += 1) {
		zoneOf[i] = tileZone(map, i);
	}
	const grid: Grid = {
		height,
		seen: new Uint8Array(width * height),
		width,
		zoneOf,
	};
	const placements: ZonePlacement[] = [];
	for (let start = 0; start < zoneOf.length; start += 1) {
		const zone = zoneOf[start] as number;
		const name = map.zoneNames[zone];
		/* Zone 0 is no zone; an index past the names (other flag bits of 2.x maps) is none either. */
		if (zone === 0 || name === undefined || grid.seen[start]) {
			continue;
		}
		placements.push({ ...fillArea(grid, start, zone), zone: name });
	}
	return placements;
}
