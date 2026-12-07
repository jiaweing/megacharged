import {
	type Ring,
	ringsBox,
	signedArea,
} from "@mocodb/game-data/geometry/ring";

/**
 * An area's ground as a grid of tiles, so the plate placement can ask "is
 * this spot on the area's ground, and how far from its edge" in one lookup
 * instead of walking the outline (the story map asks hundreds of times per
 * zoom level). Built once per outline by scanlines (even-odd, like the SVG
 * fill) and a two-pass distance sweep. Pure.
 */
export interface AreaField {
	/** Tiles from each ground tile's centre to the nearest tile off the ground; 0 off it. */
	edge: Float32Array;
	h: number;
	/** 1 where the tile is inside an outer ring (the area with its walls), else 0. */
	hull: Uint8Array;
	w: number;
	/** Top left corner of the grid in tiles. */
	x0: number;
	y0: number;
}

const DIAGONAL = Math.SQRT2;

/** Even-odd scanline fill of rings into a grid: 1 for each tile whose centre is inside. */
function fill(
	rings: readonly Ring[],
	grid: { h: number; w: number; x0: number; y0: number }
): Uint8Array {
	const out = new Uint8Array(grid.w * grid.h);
	for (let j = 0; j < grid.h; j += 1) {
		const yc = grid.y0 + j + 0.5;
		const xs: number[] = [];
		for (const ring of rings) {
			const n = Math.floor(ring.length / 2);
			for (let i = 0, k = n - 1; i < n; k = i, i += 1) {
				const ax = ring[i * 2] as number;
				const ay = ring[i * 2 + 1] as number;
				const bx = ring[k * 2] as number;
				const by = ring[k * 2 + 1] as number;
				if (ay > yc !== by > yc) {
					xs.push(ax + ((yc - ay) * (bx - ax)) / (by - ay));
				}
			}
		}
		xs.sort((a, b) => a - b);
		for (let p = 0; p + 1 < xs.length; p += 2) {
			const from = Math.max(0, Math.ceil((xs[p] as number) - grid.x0 - 0.5));
			const to = Math.min(
				grid.w - 1,
				Math.floor((xs[p + 1] as number) - grid.x0 - 0.5)
			);
			for (let i = from; i <= to; i += 1) {
				out[j * grid.w + i] = 1;
			}
		}
	}
	return out;
}

/** Distance in tiles from each filled tile to the nearest empty one (chamfer, two passes). */
function edgeDistances(inside: Uint8Array, w: number, h: number): Float32Array {
	const d = new Float32Array(w * h);
	const at = (i: number, j: number): number =>
		i < 0 || j < 0 || i >= w || j >= h ? 0 : (d[j * w + i] as number);
	for (let j = 0; j < h; j += 1) {
		for (let i = 0; i < w; i += 1) {
			if (inside[j * w + i]) {
				d[j * w + i] = Math.min(
					at(i - 1, j) + 1,
					at(i, j - 1) + 1,
					at(i - 1, j - 1) + DIAGONAL,
					at(i + 1, j - 1) + DIAGONAL
				);
			}
		}
	}
	for (let j = h - 1; j >= 0; j -= 1) {
		for (let i = w - 1; i >= 0; i -= 1) {
			if (inside[j * w + i]) {
				d[j * w + i] = Math.min(
					d[j * w + i] as number,
					at(i + 1, j) + 1,
					at(i, j + 1) + 1,
					at(i + 1, j + 1) + DIAGONAL,
					at(i - 1, j + 1) + DIAGONAL
				);
			}
		}
	}
	return d;
}

/** The outer rings of an outline: its pieces without their holes. */
export const outerRings = (rings: readonly Ring[]): Ring[] =>
	rings.filter((ring) => signedArea(ring) > 0);

/** The field of an outline, or undefined for an empty one. */
export function areaField(rings: readonly Ring[]): AreaField | undefined {
	const box = ringsBox([...rings]);
	if (!box) {
		return;
	}
	const x0 = Math.floor(box.minX);
	const y0 = Math.floor(box.minY);
	const grid = {
		h: Math.ceil(box.maxY) - y0,
		w: Math.ceil(box.maxX) - x0,
		x0,
		y0,
	};
	if (grid.w <= 0 || grid.h <= 0) {
		return;
	}
	const ground = fill(rings, grid);
	return {
		...grid,
		edge: edgeDistances(ground, grid.w, grid.h),
		hull: fill(outerRings(rings), grid),
	};
}

const cell = (field: AreaField, x: number, y: number): number => {
	const i = Math.floor(x - field.x0);
	const j = Math.floor(y - field.y0);
	return i < 0 || j < 0 || i >= field.w || j >= field.h ? -1 : j * field.w + i;
};

/** Tiles from the spot to the edge of the ground; 0 when the spot is off the ground. */
export const groundRoom = (field: AreaField, x: number, y: number): number => {
	const index = cell(field, x, y);
	return index < 0 ? 0 : (field.edge[index] as number);
};

/** Is the spot inside the area's outline, walls between its ground included? */
export const inHull = (field: AreaField, x: number, y: number): boolean => {
	const index = cell(field, x, y);
	return index >= 0 && field.hull[index] === 1;
};
