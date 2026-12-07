import { distanceToShape, type Point, type Ring, ringsBox } from "./ring";

/**
 * The visual centre of a shape: the inside point furthest from its edge (the
 * pole of inaccessibility), found by the quadtree search that Mapbox's
 * polylabel made known. Unlike the centre of the bounding box it always lies
 * inside, also for rings, crescents and shapes with holes. With several pieces
 * it lands in the roomiest one.
 */

interface Cell {
	/** Distance from the cell centre to the shape's edge (negative outside). */
	d: number;
	/** Half the cell size. */
	h: number;
	/** Most any point in the cell can reach: d plus the cell's half diagonal. */
	max: number;
	x: number;
	y: number;
}

const makeCell = (x: number, y: number, h: number, rings: Ring[]): Cell => {
	const d = distanceToShape({ x, y }, rings);
	return { d, h, max: d + h * Math.SQRT2, x, y };
};

/** A max-heap of cells by `max`, so the most promising cell is opened first. */
class CellQueue {
	private readonly items: Cell[] = [];

	get size(): number {
		return this.items.length;
	}

	push(cell: Cell): void {
		const { items } = this;
		items.push(cell);
		let i = items.length - 1;
		while (i > 0) {
			const parent = Math.floor((i - 1) / 2);
			if ((items[parent] as Cell).max >= cell.max) {
				break;
			}
			items[i] = items[parent] as Cell;
			i = parent;
		}
		items[i] = cell;
	}

	pop(): Cell | undefined {
		const { items } = this;
		const [top] = items;
		const last = items.pop();
		if (items.length > 0 && last) {
			let i = 0;
			for (;;) {
				const left = i * 2 + 1;
				const right = left + 1;
				let big = i;
				let bigMax = last.max;
				if (left < items.length && (items[left] as Cell).max > bigMax) {
					big = left;
					bigMax = (items[left] as Cell).max;
				}
				if (right < items.length && (items[right] as Cell).max > bigMax) {
					big = right;
				}
				if (big === i) {
					break;
				}
				items[i] = items[big] as Cell;
				i = big;
			}
			items[i] = last;
		}
		return top;
	}
}

/** Centre of mass of the whole shape (holes count negative), a good first guess. */
function centroidCell(rings: Ring[]): Cell {
	let area = 0;
	let x = 0;
	let y = 0;
	for (const ring of rings) {
		const n = Math.floor(ring.length / 2);
		for (let i = 0, j = n - 1; i < n; j = i, i += 1) {
			const ax = ring[i * 2] as number;
			const ay = ring[i * 2 + 1] as number;
			const bx = ring[j * 2] as number;
			const by = ring[j * 2 + 1] as number;
			const f = ax * by - bx * ay;
			x += (ax + bx) * f;
			y += (ay + by) * f;
			area += f * 3;
		}
	}
	if (area === 0) {
		return makeCell(rings[0]?.[0] ?? 0, rings[0]?.[1] ?? 0, 0, rings);
	}
	return makeCell(x / area, y / area, 0, rings);
}

/**
 * Visual centre of a shape in tiles, to `precision` tiles. Returns undefined
 * for a shape without area.
 */
export function polylabel(rings: Ring[], precision = 0.05): Point | undefined {
	const box = ringsBox(rings);
	if (!box) {
		return;
	}
	const width = box.maxX - box.minX;
	const height = box.maxY - box.minY;
	const size = Math.min(width, height);
	if (size === 0) {
		return;
	}
	let h = size / 2;
	const queue = new CellQueue();
	for (let x = box.minX; x < box.maxX; x += size) {
		for (let y = box.minY; y < box.maxY; y += size) {
			queue.push(makeCell(x + h, y + h, h, rings));
		}
	}
	let best = centroidCell(rings);
	const boxCentre = makeCell(
		box.minX + width / 2,
		box.minY + height / 2,
		0,
		rings
	);
	if (boxCentre.d > best.d) {
		best = boxCentre;
	}
	while (queue.size > 0) {
		const cell = queue.pop() as Cell;
		if (cell.d > best.d) {
			best = cell;
		}
		if (cell.max - best.d <= precision) {
			continue;
		}
		h = cell.h / 2;
		queue.push(makeCell(cell.x - h, cell.y - h, h, rings));
		queue.push(makeCell(cell.x + h, cell.y - h, h, rings));
		queue.push(makeCell(cell.x - h, cell.y + h, h, rings));
		queue.push(makeCell(cell.x + h, cell.y + h, h, rings));
	}
	return best.d > 0 ? { x: best.x, y: best.y } : undefined;
}
