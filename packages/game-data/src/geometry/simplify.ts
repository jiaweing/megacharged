import {
	type Point,
	type Ring,
	ringLength,
	ringPoint,
	segmentDistanceSq,
	signedArea,
} from "./ring";

/**
 * Douglas-Peucker simplification of closed rings, for drawing a shape with
 * fewer points when the map is zoomed out. `tolerance` is in tiles: no point
 * of the simplified outline is further than that from the original one.
 */

/** Marks the points between `first` and `last` that must stay. */
function keepFarthest(
	points: Point[],
	first: number,
	last: number,
	toleranceSq: number,
	keep: Uint8Array
): void {
	const stack: [number, number][] = [[first, last]];
	while (stack.length > 0) {
		const [from, to] = stack.pop() as [number, number];
		let farthest = -1;
		let farthestSq = toleranceSq;
		for (let i = from + 1; i < to; i += 1) {
			const d = segmentDistanceSq(
				points[i] as Point,
				points[from] as Point,
				points[to] as Point
			);
			if (d > farthestSq) {
				farthest = i;
				farthestSq = d;
			}
		}
		if (farthest >= 0) {
			keep[farthest] = 1;
			stack.push([from, farthest], [farthest, to]);
		}
	}
}

/** Index of the ring point furthest from point 0, to split the ring in two runs. */
function farthestFromStart(points: Point[]): number {
	const start = points[0] as Point;
	let best = 0;
	let bestSq = -1;
	points.forEach((p, i) => {
		const d = (p.x - start.x) ** 2 + (p.y - start.y) ** 2;
		if (d > bestSq) {
			best = i;
			bestSq = d;
		}
	});
	return best;
}

/**
 * One ring with fewer points, or undefined when the ring would shrink below
 * three points or to an area smaller than the tolerance can show.
 */
export function simplifyRing(ring: Ring, tolerance: number): Ring | undefined {
	const n = ringLength(ring);
	if (tolerance <= 0 || n <= 3) {
		return n >= 3 ? ring : undefined;
	}
	const points = Array.from({ length: n + 1 }, (_, i) => ringPoint(ring, i));
	const split = farthestFromStart(points.slice(0, n));
	const keep = new Uint8Array(n + 1);
	keep[0] = 1;
	keep[split] = 1;
	keep[n] = 1;
	const toleranceSq = tolerance * tolerance;
	keepFarthest(points, 0, split, toleranceSq, keep);
	keepFarthest(points, split, n, toleranceSq, keep);
	const out: Ring = [];
	for (let i = 0; i < n; i += 1) {
		if (keep[i]) {
			out.push((points[i] as Point).x, (points[i] as Point).y);
		}
	}
	if (ringLength(out) < 3 || Math.abs(signedArea(out)) < toleranceSq) {
		return;
	}
	return out;
}

/** Every ring of a shape simplified; rings too small to show are left out. */
export const simplifyShape = (rings: Ring[], tolerance: number): Ring[] =>
	rings.flatMap((ring) => {
		const simple = simplifyRing(ring, tolerance);
		return simple ? [simple] : [];
	});
