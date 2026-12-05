import { CATEGORIES, type Category } from "./model";

/**
 * Merges markers that would sit on top of each other at the current zoom into
 * one count bubble. Pure and deterministic: the same markers and radius always
 * give the same bubbles, so panning never reshuffles them.
 */

export interface ClusterPoint {
	cat: Category;
	id: string;
	/** Position in tiles. */
	x: number;
	y: number;
}

export interface Cluster {
	/** Markers in each category, for the colour ring of the bubble. */
	cats: Partial<Record<Category, number>>;
	/** Stable id, taken from the marker the bubble grew from. */
	id: string;
	ids: string[];
	/** The marker the bubble grew from: the most important one inside. */
	lead: string;
	leadCat: Category;
	/** Centre of the members, in tiles. */
	x: number;
	y: number;
}

export interface Clustering {
	clusters: Cluster[];
	/** Every marker that is inside a bubble, so the map can skip its pin. */
	inside: Set<string>;
}

const RANK = new Map<Category, number>(
	CATEGORIES.map((cat, index) => [cat, index])
);

const cellKey = (cx: number, cy: number): string => `${cx},${cy}`;

/**
 * Groups points closer than `radius` tiles to a seed. Seeds are taken in the
 * order of the side panel's categories, then in input order, so the important
 * things lead their bubble. A radius of 0 or less turns clustering off.
 */
type Cells = Map<string, number[]>;

/** Buckets point indexes by grid cell, one cell per radius. */
function bucket(points: readonly ClusterPoint[], radius: number): Cells {
	const cells: Cells = new Map();
	points.forEach((point, index) => {
		const key = cellKey(
			Math.floor(point.x / radius),
			Math.floor(point.y / radius)
		);
		const list = cells.get(key);
		if (list) {
			list.push(index);
		} else {
			cells.set(key, [index]);
		}
	});
	return cells;
}

/** Untaken points within `radius` of the seed, looked up in the 3 by 3 cells around it. */
function near(
	seed: ClusterPoint,
	points: readonly ClusterPoint[],
	cells: Cells,
	taken: Uint8Array,
	radius: number
): number[] {
	const cx = Math.floor(seed.x / radius);
	const cy = Math.floor(seed.y / radius);
	const r2 = radius * radius;
	const found: number[] = [];
	for (const dx of [-1, 0, 1]) {
		for (const dy of [-1, 0, 1]) {
			for (const index of cells.get(cellKey(cx + dx, cy + dy)) ?? []) {
				const point = points[index];
				if (point && !taken[index]) {
					const ox = point.x - seed.x;
					const oy = point.y - seed.y;
					if (ox * ox + oy * oy <= r2) {
						found.push(index);
					}
				}
			}
		}
	}
	return found.sort((a, b) => a - b);
}

/** One bubble out of its members. */
function bubble(seed: ClusterPoint, members: ClusterPoint[]): Cluster {
	const cats: Partial<Record<Category, number>> = {};
	let sx = 0;
	let sy = 0;
	for (const point of members) {
		cats[point.cat] = (cats[point.cat] ?? 0) + 1;
		sx += point.x;
		sy += point.y;
	}
	return {
		cats,
		id: `cluster:${seed.id}`,
		ids: members.map((point) => point.id),
		lead: seed.id,
		leadCat: seed.cat,
		x: sx / members.length,
		y: sy / members.length,
	};
}

/**
 * Groups points closer than `radius` tiles to a seed. Seeds are taken in the
 * order of the side panel's categories, then in input order, so the important
 * things lead their bubble. A radius of 0 or less turns clustering off.
 */
export function clusterMarkers(
	points: readonly ClusterPoint[],
	radius: number
): Clustering {
	const clusters: Cluster[] = [];
	const inside = new Set<string>();
	if (!(radius > 0) || points.length < 2) {
		return { clusters, inside };
	}
	const cells = bucket(points, radius);
	const rank = (index: number): number =>
		RANK.get((points[index] as ClusterPoint).cat) ?? 0;
	const order = points
		.map((_, index) => index)
		.sort((a, b) => rank(a) - rank(b) || a - b);
	const taken = new Uint8Array(points.length);

	for (const seedIndex of order) {
		const seed = points[seedIndex];
		if (!seed || taken[seedIndex]) {
			continue;
		}
		const found = near(seed, points, cells, taken, radius);
		if (found.length < 2) {
			continue;
		}
		const members = found.map((index) => {
			taken[index] = 1;
			const point = points[index] as ClusterPoint;
			inside.add(point.id);
			return point;
		});
		clusters.push(bubble(seed, members));
	}

	return { clusters, inside };
}

/**
 * Folds what sits right on top of a lead marker (a boss) into a badge on it:
 * bubbles and single pins whose centre is within `reach` tiles. Each fold is
 * a cluster led by the boss, at the boss. The boss itself stays a pin.
 */
export function foldIntoLeads(
	clustering: Clustering,
	singles: readonly ClusterPoint[],
	leads: readonly ClusterPoint[],
	reach: number
): Clustering {
	if (!(reach > 0) || leads.length === 0) {
		return clustering;
	}
	const r2 = reach * reach;
	const close = (lead: ClusterPoint, x: number, y: number) =>
		(x - lead.x) ** 2 + (y - lead.y) ** 2 <= r2;
	const inside = new Set(clustering.inside);
	let rest = clustering.clusters;
	let loose = singles.filter((point) => !inside.has(point.id));
	const folded: Cluster[] = [];
	for (const lead of leads) {
		const bubbles = rest.filter((c) => close(lead, c.x, c.y));
		const pins = loose.filter((p) => close(lead, p.x, p.y));
		if (bubbles.length === 0 && pins.length === 0) {
			continue;
		}
		rest = rest.filter((c) => !bubbles.includes(c));
		loose = loose.filter((p) => !pins.includes(p));
		const members: ClusterPoint[] = [lead, ...pins];
		const cats: Partial<Record<Category, number>> = { [lead.cat]: 1 };
		const ids = [lead.id];
		for (const point of pins) {
			inside.add(point.id);
			ids.push(point.id);
			cats[point.cat] = (cats[point.cat] ?? 0) + 1;
		}
		for (const c of bubbles) {
			ids.push(...c.ids);
			for (const [cat, count] of Object.entries(c.cats) as [
				Category,
				number,
			][]) {
				cats[cat] = (cats[cat] ?? 0) + count;
			}
		}
		folded.push({
			cats,
			id: `cluster:${lead.id}`,
			ids,
			lead: lead.id,
			leadCat: lead.cat,
			x: members[0]?.x ?? lead.x,
			y: members[0]?.y ?? lead.y,
		});
	}
	return { clusters: [...rest, ...folded], inside };
}

/**
 * Screen pixels a bubble reaches over: markers closer than this merge. Wide
 * when the whole area is in view, about one pin across when zoomed in, so
 * only pins that would really overlap still merge.
 */
export const CLUSTER_FAR_PX = 58;
export const CLUSTER_NEAR_PX = 32;
/** Pixels per tile where the reach starts to narrow, and where it is narrowest. */
const REACH_FROM_TILE_PX = 4;
const REACH_TO_TILE_PX = 12;
/** At this many screen pixels per tile and closer, every marker shows. */
export const CLUSTER_OFF_TILE_PX = 20;
/** Zoom steps per doubling; the bubbles are worked out again only per step. */
export const CLUSTER_STEPS_PER_OCTAVE = 3;

/** The zoom step for a zoom, in screen pixels per tile. */
export const clusterStep = (tilePx: number): number =>
	tilePx >= CLUSTER_OFF_TILE_PX || !(tilePx > 0)
		? Number.POSITIVE_INFINITY
		: Math.floor(Math.log2(tilePx) * CLUSTER_STEPS_PER_OCTAVE);

/** The merge radius in tiles for a zoom step, or 0 when clustering is off. */
export const clusterRadius = (step: number): number => {
	if (!Number.isFinite(step)) {
		return 0;
	}
	const tilePx = 2 ** (step / CLUSTER_STEPS_PER_OCTAVE);
	const t = Math.min(
		1,
		Math.max(
			0,
			(tilePx - REACH_FROM_TILE_PX) / (REACH_TO_TILE_PX - REACH_FROM_TILE_PX)
		)
	);
	const reach = CLUSTER_FAR_PX + (CLUSTER_NEAR_PX - CLUSTER_FAR_PX) * t;
	return reach / tilePx;
};
