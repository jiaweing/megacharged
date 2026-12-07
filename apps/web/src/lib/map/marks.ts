import { bubbleReach, mergeBySeed } from "./cluster";
import { bubblePx, pinPx } from "./mark-size";
import { clusterRuleOf, type MarkerType, rankOf } from "./marker-types";
import type { Category } from "./model";
import { levelTilePx, MAX_TILE_PX, MAX_ZOOM_LEVEL } from "./zoom-level";

/**
 * What the map draws for its markers at one zoom level: single pins, count
 * bubbles, stacks (a pin that carries "+N" of the pins it would cover) and
 * piles (pins on one spot that no zoom can split: one pin and "+N" that opens
 * the list). Pure: the map runs it once per zoom level (./zoom-level.ts) and
 * when the markers, the filters or the pick change, never per frame.
 *
 * The rules per marker type live in the type table (./marker-types.ts,
 * `cluster` and `rank`); this applies them:
 * 1. Piles: pins that still cover each other at the closest zoom. Always, as
 *    there is no other way to reach them; their lead is the picked marker,
 *    else the most important one.
 * 2. With "Group nearby" on: count bubbles of the spawns and points whose
 *    type has not split yet at this zoom.
 * 3. With "Group nearby" on: anything that would still cover another thing
 *    on screen merges under the most important one: a stack led by a pin, or
 *    a bigger bubble when a bubble leads. Repeated until nothing touches.
 * The picked marker and the picked out group never merge (a pile they are
 * in stays a pile, led by them).
 */

export interface MarkPoint {
	cat: Category;
	id: string;
	type: MarkerType;
	x: number;
	y: number;
}

export type MarkKind = "bubble" | "pile" | "pin" | "stack";

export interface Mark {
	/** Markers inside per category, for the colour ring. */
	cats: Partial<Record<Category, number>>;
	/** Stable id: the lead marker's id, with the kind in front for merged marks. */
	id: string;
	/** Every marker inside, the lead first. */
	ids: string[];
	kind: MarkKind;
	/** The marker whose pin stands for the mark (a bubble's: the one it grew from). */
	lead: string;
	leadCat: Category;
	leadType: MarkerType;
	/** The lead is the picked marker. */
	picked: boolean;
	rank: number;
	/** Tiles: the lead's spot, or the middle of a bubble's markers. */
	x: number;
	y: number;
}

export interface MarkOptions {
	/** The map panel's "Group nearby" switch. */
	grouped: boolean;
	/** Markers that keep their own pin: the picked one and the picked out group. */
	keep?: ReadonlySet<string>;
	level: number;
	selectedId?: string;
}

/**
 * Two marks stack when their centres are closer than their sizes added and
 * halved, times this share: 1, they would touch. A pile is stricter: they
 * would still cover each other by a fifth at the closest zoom (the game's
 * icons have soft, see-through edges, so a slight touch still reads).
 */
export const STACK_SHARE = 1;
export const PILE_SHARE = 0.8;
/** At most this many rounds of stacking; each round merges what the last one left touching. */
const STACK_ROUNDS = 4;

interface Unit extends Mark {
	count: number;
	keep: boolean;
	sx: number;
	sy: number;
}

const unitOf = (point: MarkPoint, keep: boolean, picked: boolean): Unit => ({
	cats: { [point.cat]: 1 },
	count: 1,
	id: point.id,
	ids: [point.id],
	keep,
	kind: "pin",
	lead: point.id,
	leadCat: point.cat,
	leadType: point.type,
	picked,
	rank: rankOf(point.type),
	sx: point.x,
	sy: point.y,
	x: point.x,
	y: point.y,
});

/** One unit out of a group, led by `lead`. */
function combine(group: Unit[], kind: MarkKind, lead: Unit): Unit {
	const cats: Partial<Record<Category, number>> = {};
	const ids = [...lead.ids];
	let count = 0;
	let sx = 0;
	let sy = 0;
	let keep = false;
	for (const unit of group) {
		count += unit.count;
		sx += unit.sx;
		sy += unit.sy;
		keep ||= unit.keep;
		if (unit !== lead) {
			ids.push(...unit.ids);
		}
		for (const [cat, n] of Object.entries(unit.cats) as [Category, number][]) {
			cats[cat] = (cats[cat] ?? 0) + n;
		}
	}
	const bubble = kind === "bubble";
	return {
		cats,
		count,
		id: `${kind}:${lead.lead}`,
		ids,
		keep,
		kind,
		lead: lead.lead,
		leadCat: lead.leadCat,
		leadType: lead.leadType,
		picked: lead.picked,
		rank: lead.rank,
		sx,
		sy,
		x: bubble ? sx / count : lead.x,
		y: bubble ? sy / count : lead.y,
	};
}

/** Screen size of a unit at a level. */
const sizeOf = (unit: Unit, level: number): number =>
	unit.kind === "bubble"
		? bubblePx(unit.count, level)
		: pinPx(unit.leadCat, level, unit.picked);

/** Merges what would touch (`share` 1) or cover each other at `tilePx` with pins sized for `level`. */
function touching(
	units: readonly Unit[],
	level: number,
	tilePx: number,
	share: number
): Unit[][] {
	const reach = (a: Unit, b: Unit) =>
		((sizeOf(a, level) + sizeOf(b, level)) / 2) * (share / tilePx);
	let biggest = 0;
	for (const unit of units) {
		biggest = Math.max(biggest, sizeOf(unit, level));
	}
	// Piles take in the picked marker too: no zoom can take it out of one.
	const ignoreKeep = share === PILE_SHARE;
	const items = ignoreKeep
		? units.map((unit) => ({ ...unit, keep: false }))
		: units;
	const groups = mergeBySeed(items, reach, biggest * (share / tilePx));
	if (!ignoreKeep) {
		return groups;
	}
	const byId = new Map(units.map((unit) => [unit.id, unit]));
	return groups.map((group) => group.map((item) => byId.get(item.id) as Unit));
}

/** Piles: pins that cover each other even at the closest zoom. */
function piles(units: readonly Unit[]): Unit[] {
	return touching(units, MAX_ZOOM_LEVEL, MAX_TILE_PX, PILE_SHARE).map(
		(group) => {
			if (group.length < 2) {
				return group[0] as Unit;
			}
			const lead =
				group.find((unit) => unit.picked) ??
				group.find((unit) => unit.keep) ??
				(group[0] as Unit);
			return combine(group, "pile", lead);
		}
	);
}

/** Count bubbles of the spawns and points that have not split yet at this zoom. */
function bubbles(units: readonly Unit[], tilePx: number): Unit[] {
	const open = (unit: Unit) =>
		!unit.keep && clusterRuleOf(unit.leadType).splitTilePx > tilePx;
	const rest = units.filter((unit) => !open(unit));
	const groups = mergeBySeed(
		units.filter(open),
		() => bubbleReach(tilePx),
		bubbleReach(tilePx)
	);
	for (const group of groups) {
		rest.push(
			group.length < 2
				? (group[0] as Unit)
				: combine(group, "bubble", group[0] as Unit)
		);
	}
	return rest;
}

/** Stacks: whatever would still cover something else merges under the most important one. */
function stacks(units: readonly Unit[], level: number, tilePx: number): Unit[] {
	let current = [...units];
	for (let round = 0; round < STACK_ROUNDS; round += 1) {
		const groups = touching(current, level, tilePx, STACK_SHARE);
		if (groups.length === current.length) {
			break;
		}
		current = groups.map((group) => {
			const lead = group[0] as Unit;
			if (group.length < 2) {
				return lead;
			}
			return combine(group, lead.kind === "bubble" ? "bubble" : "stack", lead);
		});
	}
	return current;
}

const toMark = ({ count, keep, sx, sy, ...mark }: Unit): Mark => mark;

/**
 * Points with their piles made: what the marks of every zoom level start
 * from. Piles do not depend on the zoom, so the map makes them once per set
 * of markers and pick, not once per level.
 */
export interface Piled {
	readonly units: readonly Unit[];
}

/** Step 1, for every level at once: piles of the pins no zoom can split. */
export function pileUp(
	points: readonly MarkPoint[],
	{ keep, selectedId }: Pick<MarkOptions, "keep" | "selectedId">
): Piled {
	const units = points.map((point) =>
		unitOf(
			point,
			point.id === selectedId || (keep?.has(point.id) ?? false),
			point.id === selectedId
		)
	);
	return { units: piles(units) };
}

/** Steps 2 and 3 for one level: count bubbles and stacks, when grouped. */
export function marksAtLevel(
	{ units }: Piled,
	{ grouped, level }: Pick<MarkOptions, "grouped" | "level">
): Mark[] {
	if (!grouped) {
		return units.map(toMark);
	}
	const tilePx = levelTilePx(level);
	const group = (part: readonly Unit[]) =>
		stacks(bubbles(part, tilePx), level, tilePx);
	// The picked out group (a focused record's spawns) groups with itself,
	// so a boss with a hundred spawns reads as a few counts, never as a wall
	// of icons. It still never merges with other types, and the picked pin
	// keeps its own.
	const groupOwn = units.filter((unit) => unit.keep && !unit.picked);
	if (groupOwn.length < 2) {
		return group(units).map(toMark);
	}
	const others = units.filter((unit) => !(unit.keep && !unit.picked));
	const own = group(groupOwn.map((unit) => ({ ...unit, keep: false }))).map(
		(unit) => ({ ...unit, keep: true })
	);
	return [...group(others), ...own].map(toMark);
}

/** The marks to draw for `points` at a zoom level. */
export function layoutMarks(
	points: readonly MarkPoint[],
	options: MarkOptions
): Mark[] {
	return marksAtLevel(pileUp(points, options), options);
}
