/**
 * Merging of things that sit close on the map, by seed: the most important
 * thing (lowest rank) takes in what is within reach of it, then the next one
 * left over, and so on. Pure and deterministic: the same input always gives
 * the same groups, so a pan never reshuffles them. Used for the count bubbles
 * of the spawns, the stacks of pins that would cover each other, and the
 * piles no zoom can split (./marks.ts).
 */

export interface Mergeable {
	/** How many markers it holds; bigger leads a tie of rank. */
	count: number;
	/** Never merges: the picked marker and the picked out group keep their own pin. */
	keep?: boolean;
	rank: number;
	/** Position in tiles. */
	x: number;
	y: number;
}

/**
 * Grid cells are numbered, not named: a string key per lookup was most of the
 * time of a pass on the story map. Cell coordinates are offset so negative
 * ones stay apart; no map is near this many cells across.
 */
const CELL_OFFSET = 16_384;
const CELL_STRIDE = 32_768;
export const cellKey = (cx: number, cy: number): number =>
	(cx + CELL_OFFSET) * CELL_STRIDE + (cy + CELL_OFFSET);

/** Items by grid cell of `size` tiles, as indexes into the list. */
function bucketByCell(
	items: readonly Mergeable[],
	size: number
): Map<number, number[]> {
	const cells = new Map<number, number[]>();
	items.forEach((item, index) => {
		const key = cellKey(Math.floor(item.x / size), Math.floor(item.y / size));
		const list = cells.get(key);
		if (list) {
			list.push(index);
		} else {
			cells.set(key, [index]);
		}
	});
	return cells;
}

/** Indexes in seed order: lowest rank, then biggest count, then input order. */
function seedOrder(items: readonly Mergeable[]): number[] {
	return items
		.map((_, index) => index)
		.sort((a, b) => {
			const ia = items[a] as Mergeable;
			const ib = items[b] as Mergeable;
			return ia.rank - ib.rank || ib.count - ia.count || a - b;
		});
}

/** Indexes of the free items within reach of the seed, in input order. */
function withinReach<T extends Mergeable>(
	seed: T,
	items: readonly T[],
	cells: ReadonlyMap<number, number[]>,
	size: number,
	taken: Uint8Array,
	reach: (seed: T, other: T) => number
): number[] {
	const cx = Math.floor(seed.x / size);
	const cy = Math.floor(seed.y / size);
	const found: number[] = [];
	for (let dx = -1; dx <= 1; dx += 1) {
		for (let dy = -1; dy <= 1; dy += 1) {
			for (const index of cells.get(cellKey(cx + dx, cy + dy)) ?? []) {
				const other = items[index] as T;
				if (taken[index] || other.keep) {
					continue;
				}
				const limit = reach(seed, other);
				const ox = other.x - seed.x;
				const oy = other.y - seed.y;
				if (ox * ox + oy * oy <= limit * limit) {
					found.push(index);
				}
			}
		}
	}
	return found.sort((a, b) => a - b);
}

/**
 * Groups items by seed. `reach(a, b)` is how close (tiles) two items must be
 * to merge; `maxReach` the most it can be, which sizes the search grid. Each
 * group comes back seed first; an item that merges with nothing is a group of
 * one.
 */
export function mergeBySeed<T extends Mergeable>(
	items: readonly T[],
	reach: (seed: T, other: T) => number,
	maxReach: number
): T[][] {
	if (!(maxReach > 0)) {
		return items.map((item) => [item]);
	}
	const cells = bucketByCell(items, maxReach);
	const taken = new Uint8Array(items.length);
	const groups: T[][] = [];
	for (const seedIndex of seedOrder(items)) {
		if (taken[seedIndex]) {
			continue;
		}
		const seed = items[seedIndex] as T;
		taken[seedIndex] = 1;
		const group = [seed];
		if (!seed.keep) {
			for (const index of withinReach(
				seed,
				items,
				cells,
				maxReach,
				taken,
				reach
			)) {
				taken[index] = 1;
				group.push(items[index] as T);
			}
		}
		groups.push(group);
	}
	return groups;
}

/**
 * Screen pixels a count bubble reaches over: spawns closer than this merge.
 * Wide when the whole area is in view, about one pin across when zoomed in,
 * so only pins that would really crowd each other still merge.
 */
export const CLUSTER_FAR_PX = 58;
export const CLUSTER_NEAR_PX = 32;
/** Pixels per tile where the reach starts to narrow, and where it is narrowest. */
const REACH_FROM_TILE_PX = 4;
const REACH_TO_TILE_PX = 12;

/** The count bubble reach in tiles at a zoom of `tilePx` screen pixels per tile. */
export const bubbleReach = (tilePx: number): number => {
	if (!(tilePx > 0)) {
		return 0;
	}
	const t = Math.min(
		1,
		Math.max(
			0,
			(tilePx - REACH_FROM_TILE_PX) / (REACH_TO_TILE_PX - REACH_FROM_TILE_PX)
		)
	);
	return (CLUSTER_FAR_PX + (CLUSTER_NEAR_PX - CLUSTER_FAR_PX) * t) / tilePx;
};
