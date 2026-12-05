/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import {
	CLUSTER_OFF_TILE_PX,
	type ClusterPoint,
	clusterMarkers,
	clusterRadius,
	clusterStep,
	foldIntoLeads,
} from "./cluster";

const at = (
	id: string,
	x: number,
	y: number,
	cat: ClusterPoint["cat"] = "monster"
): ClusterPoint => ({ cat, id, x, y });

describe("clusterMarkers", () => {
	test("merges close markers and leaves far ones alone", () => {
		const { clusters, inside } = clusterMarkers(
			[at("a", 0, 0), at("b", 1, 1), at("c", 2, 0), at("far", 40, 40)],
			4
		);
		expect(clusters).toHaveLength(1);
		expect(clusters[0]?.ids).toEqual(["a", "b", "c"]);
		expect(clusters[0]?.x).toBe(1);
		expect(clusters[0]?.y).toBeCloseTo(1 / 3);
		expect(inside.has("far")).toBe(false);
		expect([...inside].sort()).toEqual(["a", "b", "c"]);
	});

	test("counts each category for the ring", () => {
		const { clusters } = clusterMarkers(
			[at("m1", 0, 0), at("m2", 1, 0), at("e1", 0, 1, "event")],
			3
		);
		expect(clusters[0]?.cats).toEqual({ event: 1, monster: 2 });
	});

	test("seeds from the most important category", () => {
		const { clusters } = clusterMarkers(
			[at("c", 0, 0, "chest"), at("e", 3, 0, "event"), at("c2", 6, 0, "chest")],
			3.5
		);
		// The event leads, so it takes both chests into one bubble.
		expect(clusters).toHaveLength(1);
		expect(clusters[0]?.id).toBe("cluster:e");
		expect(clusters[0]?.lead).toBe("e");
		expect(clusters[0]?.leadCat).toBe("event");
	});

	test("finds neighbours across grid cells", () => {
		const { clusters } = clusterMarkers(
			[at("a", 3.9, 3.9), at("b", 4.1, 4.1)],
			4
		);
		expect(clusters).toHaveLength(1);
	});

	test("gives the same bubbles for the same input", () => {
		const points = Array.from({ length: 200 }, (_, i) =>
			at(`p${i}`, (i * 37) % 97, (i * 53) % 89)
		);
		const one = clusterMarkers(points, 6);
		const two = clusterMarkers(points, 6);
		expect(two.clusters).toEqual(one.clusters);
		const total =
			one.clusters.reduce((sum, c) => sum + c.ids.length, 0) +
			points.filter((p) => !one.inside.has(p.id)).length;
		expect(total).toBe(points.length);
	});

	test("is off for a radius of 0 or a single marker", () => {
		expect(clusterMarkers([at("a", 0, 0), at("b", 0, 0)], 0).clusters).toEqual(
			[]
		);
		expect(clusterMarkers([at("a", 0, 0)], 5).clusters).toEqual([]);
	});
});

describe("foldIntoLeads", () => {
	test("folds only what sits on the boss into its badge", () => {
		const rest = [
			at("a", 0.5, 0),
			at("b", 1, 0),
			at("far1", 20, 0),
			at("far2", 21, 0),
			at("lone", 8, 8),
		];
		const boss = at("boss", 0, 0, "boss");
		const folded = foldIntoLeads(clusterMarkers(rest, 3), rest, [boss], 1.5);
		const badge = folded.clusters.find((c) => c.lead === "boss");
		expect(badge?.ids).toEqual(["boss", "a", "b"]);
		expect(badge?.cats).toEqual({ boss: 1, monster: 2 });
		expect(badge?.x).toBe(0);
		// The far pair keeps its own bubble, and the lone pin stays a pin.
		expect(folded.clusters.some((c) => c.ids.includes("far1"))).toBe(true);
		expect(folded.inside.has("lone")).toBe(false);
		expect(folded.inside.has("boss")).toBe(false);
	});

	test("leaves everything alone without bosses", () => {
		const rest = [at("a", 0, 0), at("b", 1, 0)];
		const plain = clusterMarkers(rest, 3);
		expect(foldIntoLeads(plain, rest, [], 2)).toBe(plain);
	});
});

describe("zoom steps", () => {
	test("turn clustering off when zoomed in", () => {
		expect(clusterRadius(clusterStep(CLUSTER_OFF_TILE_PX))).toBe(0);
		expect(clusterRadius(clusterStep(80))).toBe(0);
	});

	test("give a wider radius in tiles the further out the map is", () => {
		const near = clusterRadius(clusterStep(12));
		const far = clusterRadius(clusterStep(3));
		expect(near).toBeGreaterThan(0);
		expect(far).toBeGreaterThan(near);
	});

	test("change only a few times per doubling of zoom", () => {
		expect(clusterStep(8)).toBe(clusterStep(8.4));
		expect(clusterStep(8)).not.toBe(clusterStep(16));
	});
});
