import type { Ring } from "./ring";

/**
 * Outlines of shapes the game paints on its tile grid: whole tiles, boxes of
 * tiles and half tiles cut along a diagonal (the `areaDiagonals` of a Chaos
 * Fog encounter). Each tile is split into four quarter triangles that meet at
 * its centre; a whole tile fills all four, a half tile two. The outline is
 * every triangle edge that no other filled triangle shares, chained into
 * rings. Outer rings come out with a positive signed area, holes negative.
 */

/** Quarter triangles of a tile, named by the tile side they lie on. */
const TOP = 0;
const RIGHT = 1;
const BOTTOM = 2;
const LEFT = 3;
const ALL_QUARTERS = [TOP, RIGHT, BOTTOM, LEFT] as const;

/**
 * Half tiles by the corner they fill, as numbered in `areaDiagonals`
 * ([x, y, corner]): 1 top left, 2 top right, 3 bottom right, 4 bottom left.
 * Checked on 14.4.0: every half tile sits outside a corner of the encounter's
 * boxes and fills the side that touches them.
 */
export const HALF_TILE_QUARTERS: Record<number, readonly number[]> = {
	1: [TOP, LEFT],
	2: [TOP, RIGHT],
	3: [RIGHT, BOTTOM],
	4: [BOTTOM, LEFT],
};

/** Room for doubled coordinates: tiles up to 8191 across. */
const SPAN = 16_384;
const OFFSET = 4096;

/** One number per point of the doubled grid (tile corners and centres). */
const pointId = (x2: number, y2: number): number =>
	(x2 + OFFSET) * SPAN + (y2 + OFFSET);
const pointX = (id: number): number => Math.floor(id / SPAN) - OFFSET;
const pointY = (id: number): number => (id % SPAN) - OFFSET;

/** The three corners of a quarter triangle, doubled, in drawing order. */
function quarterCorners(x: number, y: number, quarter: number): number[] {
	const l = x * 2;
	const t = y * 2;
	const r = l + 2;
	const b = t + 2;
	const c = pointId(l + 1, t + 1);
	switch (quarter) {
		case TOP:
			return [pointId(l, t), pointId(r, t), c];
		case RIGHT:
			return [pointId(r, t), pointId(r, b), c];
		case BOTTOM:
			return [pointId(r, b), pointId(l, b), c];
		default:
			return [pointId(l, b), pointId(l, t), c];
	}
}

/** A set of filled quarter triangles on the tile grid. */
export class TileShape {
	private readonly quarters = new Set<string>();

	/** Fills whole tiles: a box `w` by `h` tiles from its top left tile. */
	addBox(x: number, y: number, w: number, h: number): this {
		for (let ty = y; ty < y + h; ty += 1) {
			for (let tx = x; tx < x + w; tx += 1) {
				this.addTile(tx, ty);
			}
		}
		return this;
	}

	addTile(x: number, y: number): this {
		for (const quarter of ALL_QUARTERS) {
			this.quarters.add(`${x},${y},${quarter}`);
		}
		return this;
	}

	/** Fills the half of a tile at one corner (see HALF_TILE_QUARTERS). */
	addHalfTile(x: number, y: number, corner: number): this {
		for (const quarter of HALF_TILE_QUARTERS[corner] ?? []) {
			this.quarters.add(`${x},${y},${quarter}`);
		}
		return this;
	}

	get empty(): boolean {
		return this.quarters.size === 0;
	}

	/** Area in square tiles. */
	get area(): number {
		return this.quarters.size / 4;
	}

	/** The outline: outer rings and holes, in tiles. */
	outline(): Ring[] {
		return traceEdges(this.edges());
	}

	/** Directed triangle edges that no other filled triangle shares. */
	private edges(): Map<number, number[]> {
		const all = new Set<string>();
		const list: [number, number][] = [];
		for (const key of this.quarters) {
			const [x, y, quarter] = key.split(",").map(Number) as [
				number,
				number,
				number,
			];
			const [a, b, c] = quarterCorners(x, y, quarter) as [
				number,
				number,
				number,
			];
			for (const edge of [
				[a, b],
				[b, c],
				[c, a],
			] as [number, number][]) {
				all.add(`${edge[0]}>${edge[1]}`);
				list.push(edge);
			}
		}
		const out = new Map<number, number[]>();
		for (const [from, to] of list) {
			if (!all.has(`${to}>${from}`)) {
				out.set(from, [...(out.get(from) ?? []), to]);
			}
		}
		return out;
	}
}

/** Turn from direction a to direction b: positive left, negative right. */
const cross = (ax: number, ay: number, bx: number, by: number): number =>
	ax * by - ay * bx;

/**
 * Chains boundary edges into closed rings. Where two rings touch at one point,
 * the walk takes the sharpest turn to the same side every time, so the rings
 * stay simple. Points in the middle of a straight run are dropped.
 */
function traceEdges(out: Map<number, number[]>): Ring[] {
	const rings: Ring[] = [];
	for (const [start, targets] of out) {
		while (targets.length > 0) {
			const ids: number[] = [start];
			let prev = start;
			let at = targets.shift() as number;
			while (at !== start) {
				ids.push(at);
				const next = out.get(at) ?? [];
				if (next.length === 0) {
					break;
				}
				const pick = pickTurn(prev, at, next);
				const [to] = next.splice(pick, 1) as [number];
				prev = at;
				at = to;
			}
			const ring = dropStraightPoints(ids);
			if (ring.length >= 6) {
				rings.push(ring);
			}
		}
	}
	return rings;
}

/** Index of the outgoing edge that turns furthest one way, at a pinch point. */
function pickTurn(prev: number, at: number, next: number[]): number {
	if (next.length === 1) {
		return 0;
	}
	const ax = pointX(at) - pointX(prev);
	const ay = pointY(at) - pointY(prev);
	let best = 0;
	let bestTurn = Number.NEGATIVE_INFINITY;
	next.forEach((to, i) => {
		const bx = pointX(to) - pointX(at);
		const by = pointY(to) - pointY(at);
		const turn = Math.atan2(cross(ax, ay, bx, by), ax * bx + ay * by);
		if (turn > bestTurn) {
			bestTurn = turn;
			best = i;
		}
	});
	return best;
}

/** Ring points in tiles, without the points where the outline runs straight on. */
function dropStraightPoints(ids: number[]): Ring {
	const n = ids.length;
	const ring: Ring = [];
	for (let i = 0; i < n; i += 1) {
		const prev = ids[(i - 1 + n) % n] as number;
		const at = ids[i] as number;
		const next = ids[(i + 1) % n] as number;
		const straight =
			cross(
				pointX(at) - pointX(prev),
				pointY(at) - pointY(prev),
				pointX(next) - pointX(at),
				pointY(next) - pointY(at)
			) === 0;
		if (!straight) {
			ring.push(pointX(at) / 2, pointY(at) / 2);
		}
	}
	return ring;
}
