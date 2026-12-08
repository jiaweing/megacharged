import { cellKey } from "./cluster";
import { runToEnd } from "./slice";

/**
 * One placement pass for every name on the map: area plates of a story map,
 * pin names and zone names share one space, and none of them may cover
 * another name or a pin. Names go in order of importance (the picked thing
 * first, then by rank of the type table, ./marker-types.ts); each takes the
 * first of its spots that is clear, and a name with no clear spot is left out
 * at this zoom. The picked thing's name is always shown: on its first clear
 * spot, else on its first spot.
 *
 * A name that may lie over counts (a story map's area plate, `over`) is then
 * moved off them where it can be: once every name has its spot, each such
 * name on a count goes to the first of its spots, showing as much of the
 * name, that is clear of everything. Second, so that it costs no other name
 * its spot: taking the clear spots first would.
 *
 * A placement holds for a whole zoom level (./zoom-level.ts): names and pins
 * keep their size on screen while the distances between them grow with the
 * zoom, so two boxes are tested over every zoom of the level, not just one.
 * The map places names when the level changes and never while panning or
 * pinching inside it. Pure; positions are in tiles, sizes in screen pixels.
 */

/** A box on the map: its anchor in tiles and its centre's offset and half size in screen pixels. */
export interface Box {
	/** Centre offset from the anchor, screen pixels. */
	dx: number;
	dy: number;
	/** Half width and half height, screen pixels. */
	hh: number;
	hw: number;
	/** Anchor, tiles. */
	x: number;
	y: number;
}

/** One place a name can go, with its box; `side` names it for the design hooks. */
export interface LabelSpot extends Box {
	/**
	 * How much of the name the spot shows, 0 (or unset) the most: a story
	 * map's whole plate is 0, its number alone 1. Spots come best grade first.
	 */
	grade?: number;
	side: string;
}

export interface LabelItem {
	/**
	 * Spots for when none of `spots` is clear: the first of these that covers
	 * no other name and no obstacle above cover tier `over`, then one more,
	 * up to `coverUpTo`, marked side "cover". For a story map's area numbers: on
	 * a far zoom a small area is all under its own pins, and it must still be
	 * numbered if it can.
	 */
	cover?: () => Iterable<LabelSpot>;
	/** The highest cover tier the cover spots may cover (LabelObstacle.soft). */
	coverUpTo?: number;
	/** Unique among all names: "pin:", "zone:" or "place:" and the thing's id. */
	id: string;
	/** Always shown: the picked thing. */
	must?: boolean;
	/**
	 * Obstacles up to this cover tier (LabelObstacle.soft) do not block the
	 * item's spots: a story map's area plate goes over spawn counts.
	 */
	over?: number;
	/** Mark the name belongs to: its own pin is not in its way. */
	owner?: string;
	/** Lower goes first. */
	rank: number;
	/** Spots best first; a function is asked only when the first spots are taken. */
	spots: readonly LabelSpot[] | (() => Iterable<LabelSpot>);
	/** Among equal ranks, bigger goes first (a zone's room). */
	weight?: number;
}

/** A pin, bubble or badge on the map, which no name may cover. */
export interface LabelObstacle extends Box {
	/** The mark it is part of. */
	owner?: string;
	/**
	 * Which items may cover it (LabelItem.over, coverUpTo): 1 a count, 2 a
	 * pin less important than quests that is no way around, 3 a boss, quest
	 * or travel pin; unset never (the picked pin).
	 */
	soft?: 1 | 2 | 3;
}

/** The first clear spot of an item, else its cover spot, else its first spot when it must show. */
function chooseSpot(
	item: LabelItem,
	clear: (spot: LabelSpot, soft: number) => boolean
): LabelSpot | undefined {
	const spots = typeof item.spots === "function" ? item.spots() : item.spots;
	let first: LabelSpot | undefined;
	const over = item.over ?? 0;
	for (const spot of spots) {
		first ??= spot;
		if (clear(spot, over)) {
			return spot;
		}
	}
	const cover = item.cover
		? coverSpot(item.cover, over, item.coverUpTo ?? over, clear)
		: undefined;
	return cover ?? (item.must ? first : undefined);
}

/** The first cover spot clear but for obstacles up to tier `over`, else one tier more, up to `upTo`. */
function coverSpot(
	cover: () => Iterable<LabelSpot>,
	over: number,
	upTo: number,
	clear: (spot: LabelSpot, soft: number) => boolean
): LabelSpot | undefined {
	for (let tier = over; tier <= upTo; tier += 1) {
		for (const spot of cover()) {
			if (clear(spot, tier)) {
				return { ...spot, side: "cover" };
			}
		}
	}
}

/**
 * A spot for a name that lies over a count: the first of the item's spots of
 * the grade it has now that is clear of everything, counts too.
 */
function spotOffCounts(
	item: LabelItem,
	now: LabelSpot,
	clear: (spot: LabelSpot, soft: number) => boolean
): LabelSpot | undefined {
	const spots = typeof item.spots === "function" ? item.spots() : item.spots;
	const grade = now.grade ?? 0;
	for (const spot of spots) {
		const g = spot.grade ?? 0;
		if (g > grade) {
			return;
		}
		if (g === grade && clear(spot, 0)) {
			return spot;
		}
	}
}

/** The zooms (screen pixels per tile) a placement must hold for. */
export interface ZoomRange {
	hi: number;
	lo: number;
}

/** Space kept between two names, in screen pixels. */
export const LABEL_GAP_PX = 2;
/** Side of a cell of the search grid at the level's smallest zoom, in screen pixels. */
const CELL_PX = 96;

/** Where |a * s + b| < w for s > 0, as an open interval of s. */
function within(a: number, b: number, w: number): [number, number] {
	if (a === 0) {
		return Math.abs(b) < w
			? [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]
			: [1, 0];
	}
	const s1 = (-w - b) / a;
	const s2 = (w - b) / a;
	return s1 < s2 ? [s1, s2] : [s2, s1];
}

/** Do two boxes cover each other at any zoom of the range (with `gap` pixels between them)? */
export function boxesMeet(a: Box, b: Box, range: ZoomRange, gap = 0): boolean {
	const [x0, x1] = within(a.x - b.x, a.dx - b.dx, a.hw + b.hw + gap);
	const [y0, y1] = within(a.y - b.y, a.dy - b.dy, a.hh + b.hh + gap);
	return Math.max(x0, y0, range.lo) < Math.min(x1, y1, range.hi);
}

/** The tiles a box can cover over the range: its extent at both ends. */
function extent(box: Box, range: ZoomRange) {
	const ends = (offset: number, half: number) => {
		const values = [
			(offset - half) / range.lo,
			(offset - half) / range.hi,
			(offset + half) / range.lo,
			(offset + half) / range.hi,
		];
		return [Math.min(...values), Math.max(...values)] as const;
	};
	const [x0, x1] = ends(box.dx, box.hw);
	const [y0, y1] = ends(box.dy, box.hh);
	return {
		maxX: box.x + x1,
		maxY: box.y + y1,
		minX: box.x + x0,
		minY: box.y + y0,
	};
}

/** Boxes bucketed by grid cell in tiles, so a box only meets the boxes near it (cells numbered as in ./cluster.ts). */
class BoxGrid<T extends Box> {
	private readonly cells = new Map<number, T[]>();
	private readonly cell: number;
	private readonly range: ZoomRange;

	constructor(range: ZoomRange) {
		this.range = range;
		this.cell = CELL_PX / range.lo;
	}

	private keys(box: Box): number[] {
		const { maxX, maxY, minX, minY } = extent(box, this.range);
		const keys: number[] = [];
		for (
			let cx = Math.floor(minX / this.cell);
			cx <= Math.floor(maxX / this.cell);
			cx += 1
		) {
			for (
				let cy = Math.floor(minY / this.cell);
				cy <= Math.floor(maxY / this.cell);
				cy += 1
			) {
				keys.push(cellKey(cx, cy));
			}
		}
		return keys;
	}

	remove(box: T): void {
		for (const key of this.keys(box)) {
			const list = this.cells.get(key);
			const at = list?.indexOf(box) ?? -1;
			if (list && at >= 0) {
				list.splice(at, 1);
			}
		}
	}

	add(box: T): void {
		for (const key of this.keys(box)) {
			const list = this.cells.get(key);
			if (list) {
				list.push(box);
			} else {
				this.cells.set(key, [box]);
			}
		}
	}

	any(box: Box, hit: (other: T) => boolean): boolean {
		for (const key of this.keys(box)) {
			for (const other of this.cells.get(key) ?? []) {
				if (hit(other)) {
					return true;
				}
			}
		}
		return false;
	}
}

const byImportance = (a: LabelItem, b: LabelItem): number =>
	Number(Boolean(b.must)) - Number(Boolean(a.must)) ||
	a.rank - b.rank ||
	(b.weight ?? 0) - (a.weight ?? 0) ||
	(a.id < b.id ? -1 : Number(a.id > b.id));

/** Names placed between two pauses of a sliced run (./slice.ts). */
const NAMES_PER_STEP = 24;

/**
 * Places the names for one zoom level, pausing (`yield`) every few names so
 * the map can spread a big pass over several frames (./slice.ts). Returns
 * the spot of each name shown, by id; a name left out has none.
 */
export function* placeLabelsSteps(
	items: readonly LabelItem[],
	obstacles: readonly LabelObstacle[],
	range: ZoomRange
): Generator<void, Map<string, LabelSpot>> {
	const placed = new Map<string, LabelSpot>();
	if (!(range.lo > 0 && range.hi >= range.lo)) {
		return placed;
	}
	const marks = new BoxGrid<LabelObstacle>(range);
	for (const obstacle of obstacles) {
		marks.add(obstacle);
	}
	yield;
	const names = new BoxGrid<LabelSpot>(range);
	/** For an item: no name in the way, and no mark but those of cover tier `soft` or lower. */
	const clearFor =
		(item: LabelItem) =>
		(spot: LabelSpot, soft: number): boolean =>
			!(
				names.any(spot, (other) =>
					boxesMeet(spot, other, range, LABEL_GAP_PX)
				) ||
				marks.any(
					spot,
					(mark) =>
						!(mark.soft && mark.soft <= soft) &&
						(item.owner === undefined || mark.owner !== item.owner) &&
						boxesMeet(spot, mark, range)
				)
			);
	const sorted = [...items].sort(byImportance);
	let done = 0;
	for (const item of sorted) {
		const chosen = chooseSpot(item, clearFor(item));
		if (chosen) {
			names.add(chosen);
			placed.set(item.id, chosen);
		}
		done += 1;
		if (done % NAMES_PER_STEP === 0) {
			yield;
		}
	}
	// Names over a count move off it where a spot as good is clear of everything.
	for (const item of sorted) {
		const now = placed.get(item.id);
		if (!(now && item.over) || now.side === "cover") {
			continue;
		}
		const clear = clearFor(item);
		names.remove(now);
		const onCount = !clear(now, 0);
		const better = onCount ? spotOffCounts(item, now, clear) : undefined;
		names.add(better ?? now);
		if (better) {
			placed.set(item.id, better);
			yield;
		}
	}
	return placed;
}

/** Places the names for one zoom level in one go. */
export const placeLabels = (
	items: readonly LabelItem[],
	obstacles: readonly LabelObstacle[],
	range: ZoomRange
): Map<string, LabelSpot> =>
	runToEnd(placeLabelsSteps(items, obstacles, range));
