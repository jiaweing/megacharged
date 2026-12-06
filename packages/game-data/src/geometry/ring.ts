/**
 * A closed outline in map tiles, flat: x0, y0, x1, y1, and so on. The last
 * point joins the first; it is not repeated. Tiles count right and down from
 * the top left corner of the area map, like marker positions.
 */
export type Ring = number[];

/** A point in tiles. */
export interface Point {
	x: number;
	y: number;
}

/** Number of points of a flat ring. */
export const ringLength = (ring: Ring): number => Math.floor(ring.length / 2);

/** Point `i` of a ring, wrapping around. */
export function ringPoint(ring: Ring, i: number): Point {
	const n = ringLength(ring);
	const at = ((i % n) + n) % n;
	return { x: ring[at * 2] as number, y: ring[at * 2 + 1] as number };
}

/**
 * Signed area of a ring (shoelace). The sign tells the winding: outlines
 * traced by ./outline.ts are positive and their holes negative.
 */
export function signedArea(ring: Ring): number {
	const n = ringLength(ring);
	let sum = 0;
	for (let i = 0; i < n; i += 1) {
		const a = ringPoint(ring, i);
		const b = ringPoint(ring, i + 1);
		sum += a.x * b.y - b.x * a.y;
	}
	return sum / 2;
}

/** Area covered by a shape of outer rings and holes, in square tiles. */
export const shapeArea = (rings: Ring[]): number =>
	Math.abs(rings.reduce((sum, ring) => sum + signedArea(ring), 0));

/** Smallest box around every ring, in tiles. */
export function ringsBox(
	rings: Ring[]
): { maxX: number; maxY: number; minX: number; minY: number } | undefined {
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const ring of rings) {
		for (let i = 0; i + 1 < ring.length; i += 2) {
			const x = ring[i] as number;
			const y = ring[i + 1] as number;
			minX = Math.min(minX, x);
			minY = Math.min(minY, y);
			maxX = Math.max(maxX, x);
			maxY = Math.max(maxY, y);
		}
	}
	return Number.isFinite(minX) ? { maxX, maxY, minX, minY } : undefined;
}

/** Squared distance from point `p` to the segment a-b. */
export function segmentDistanceSq(p: Point, a: Point, b: Point): number {
	let { x, y } = a;
	let dx = b.x - x;
	let dy = b.y - y;
	if (dx !== 0 || dy !== 0) {
		const t = ((p.x - x) * dx + (p.y - y) * dy) / (dx * dx + dy * dy);
		if (t > 1) {
			({ x, y } = b);
		} else if (t > 0) {
			x += dx * t;
			y += dy * t;
		}
	}
	dx = p.x - x;
	dy = p.y - y;
	return dx * dx + dy * dy;
}

/**
 * Signed distance from a point to the edge of a shape: positive inside,
 * negative outside. Inside follows the even-odd rule over all rings, so holes
 * and separate pieces both work.
 */
export function distanceToShape(p: Point, rings: Ring[]): number {
	let inside = false;
	let best = Number.POSITIVE_INFINITY;
	for (const ring of rings) {
		const n = ringLength(ring);
		for (let i = 0, j = n - 1; i < n; j = i, i += 1) {
			const a = ringPoint(ring, i);
			const b = ringPoint(ring, j);
			if (
				a.y > p.y !== b.y > p.y &&
				p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
			) {
				inside = !inside;
			}
			best = Math.min(best, segmentDistanceSq(p, a, b));
		}
	}
	return (inside ? 1 : -1) * Math.sqrt(best);
}

/** Rounds every coordinate to `digits` decimals, to keep payloads small. */
export const roundRing = (ring: Ring, digits = 2): Ring => {
	const k = 10 ** digits;
	return ring.map((value) => Math.round(value * k) / k);
};
