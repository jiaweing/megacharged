/** `[x, y, width, height]` in tiles, top left tile first. */
export type TileBox = [number, number, number, number];

/** Do two boxes of tiles overlap or share a side (touching at a corner only does not count)? */
export function boxesTouch(a: TileBox, b: TileBox): boolean {
	const [ax, ay, aw, ah] = a;
	const [bx, by, bw, bh] = b;
	const overlapX = Math.min(ax + aw, bx + bw) - Math.max(ax, bx);
	const overlapY = Math.min(ay + ah, by + bh) - Math.max(ay, by);
	return (overlapX >= 0 && overlapY > 0) || (overlapX > 0 && overlapY >= 0);
}

/**
 * Splits a list of boxes into the pieces a player sees as separate areas:
 * boxes that touch along a side belong to one piece. Pieces keep the order of
 * their first box.
 */
export function connectedBoxes(boxes: TileBox[]): TileBox[][] {
	const parent = boxes.map((_, i) => i);
	const root = (i: number): number => {
		let at = i;
		while (parent[at] !== at) {
			parent[at] = parent[parent[at] as number] as number;
			at = parent[at] as number;
		}
		return at;
	};
	for (let i = 0; i < boxes.length; i += 1) {
		for (let j = i + 1; j < boxes.length; j += 1) {
			if (boxesTouch(boxes[i] as TileBox, boxes[j] as TileBox)) {
				parent[root(j)] = root(i);
			}
		}
	}
	const pieces = new Map<number, TileBox[]>();
	boxes.forEach((box, i) => {
		const key = root(i);
		pieces.set(key, [...(pieces.get(key) ?? []), box]);
	});
	return [...pieces.values()];
}
