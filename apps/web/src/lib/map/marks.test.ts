/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { type CaseMarker, labelCase } from "./fixtures/label-cases";
import { bubblePx, pinPx } from "./mark-size";
import { clusterRuleOf } from "./marker-types";
import { layoutMarks, type Mark, STACK_SHARE } from "./marks";
import { levelTilePx, MAX_ZOOM_LEVEL, zoomLevel } from "./zoom-level";

/** The level of the zoom that fits a whole map on a screen `side` pixels across. */
const fitLevel = (map: { height: number; width: number }, side: number) =>
	zoomLevel((side / Math.max(map.width, map.height)) * 0.95);

const sizeOf = (mark: Mark, level: number) =>
	mark.kind === "bubble"
		? bubblePx(mark.ids.length, level)
		: pinPx(mark.leadCat, level, mark.picked);

/** Pairs of drawn marks that still cover each other at the smallest zoom of the level. */
function touchingPairs(marks: readonly Mark[], level: number): string[] {
	const tilePx = levelTilePx(level);
	const pairs: string[] = [];
	for (let i = 0; i < marks.length; i += 1) {
		for (let j = i + 1; j < marks.length; j += 1) {
			const a = marks[i] as Mark;
			const b = marks[j] as Mark;
			const apart = Math.hypot(a.x - b.x, a.y - b.y) * tilePx;
			if (apart < ((sizeOf(a, level) + sizeOf(b, level)) / 2) * STACK_SHARE) {
				pairs.push(`${a.id} ${b.id}`);
			}
		}
	}
	return pairs;
}

/** Every marker is in exactly one mark. */
function expectEachOnce(
	marks: readonly Mark[],
	markers: readonly CaseMarker[]
) {
	const seen = marks.flatMap((mark) => mark.ids).sort();
	expect(seen).toEqual(markers.map((marker) => marker.id).sort());
}

const isBoss = (marker?: CaseMarker) =>
	marker?.type === "boss" || marker?.type === "campaignBoss";

describe("boss icon wall (Corrupted Castle, 136 bosses)", () => {
	const map = labelCase("corrupted-castle");
	const byId = new Map(map.markers.map((marker) => [marker.id, marker]));
	const bosses = map.markers.filter(isBoss);

	test("grouped, nothing drawn covers anything else, at every zoom", () => {
		expect(bosses.length).toBe(136);
		for (
			let level = fitLevel(map, 390) - 2;
			level <= MAX_ZOOM_LEVEL;
			level += 1
		) {
			const marks = layoutMarks(map.markers, { grouped: true, level });
			expect(touchingPairs(marks, level)).toEqual([]);
			expectEachOnce(marks, map.markers);
		}
	});

	test("the wall becomes a few boss stacks, each led by a boss", () => {
		const level = fitLevel(map, 390);
		const marks = layoutMarks(map.markers, { grouped: true, level });
		const withBoss = marks.filter((mark) =>
			mark.ids.some((id) => isBoss(byId.get(id)))
		);
		expect(withBoss.length).toBeLessThan(40);
		for (const mark of withBoss) {
			expect(isBoss(byId.get(mark.lead))).toBe(true);
			expect(mark.kind === "bubble").toBe(false);
		}
		// A bubble never holds a boss: bosses are "lead" types.
		for (const mark of marks.filter((m) => m.kind === "bubble")) {
			expect(mark.ids.some((id) => isBoss(byId.get(id)))).toBe(false);
		}
	});

	test("zooming in splits the stacks", () => {
		const far = layoutMarks(map.markers, {
			grouped: true,
			level: fitLevel(map, 390),
		});
		const near = layoutMarks(map.markers, {
			grouped: true,
			level: MAX_ZOOM_LEVEL,
		});
		const bossMarks = (marks: Mark[]) =>
			marks.filter((mark) => isBoss(byId.get(mark.lead))).length;
		expect(bossMarks(near)).toBeGreaterThan(bossMarks(far) * 3);
	});

	test("the picked boss keeps its own pin in the wall", () => {
		const picked = bosses[40] as CaseMarker;
		const level = fitLevel(map, 390);
		const marks = layoutMarks(map.markers, {
			grouped: true,
			level,
			selectedId: picked.id,
		});
		const own = marks.find((mark) => mark.ids.includes(picked.id));
		expect(own?.lead).toBe(picked.id);
		expect(own?.picked).toBe(true);
		expect(own?.kind === "pin" || own?.kind === "pile").toBe(true);
	});

	test("Group nearby off: every pin on its own, only real piles capped", () => {
		const marks = layoutMarks(map.markers, {
			grouped: false,
			level: fitLevel(map, 390),
		});
		expect(marks.some((m) => m.kind === "bubble" || m.kind === "stack")).toBe(
			false
		);
		expectEachOnce(marks, map.markers);
	});
});

describe("count bubbles split per type", () => {
	const map = labelCase("corrupted-castle");
	const byId = new Map(map.markers.map((marker) => [marker.id, marker]));

	test("spawns share counts far out and none are left from 20 px per tile", () => {
		const far = layoutMarks(map.markers, {
			grouped: true,
			level: fitLevel(map, 390),
		});
		expect(far.some((mark) => mark.kind === "bubble")).toBe(true);
		const near = layoutMarks(map.markers, {
			grouped: true,
			// The first level that starts at 20 px per tile or closer.
			level: zoomLevel(clusterRuleOf("monster").splitTilePx) + 1,
		});
		expect(near.some((mark) => mark.kind === "bubble")).toBe(false);
	});

	test("from 8 px per tile no bubble is made of points alone", () => {
		const level = zoomLevel(clusterRuleOf("chest").splitTilePx) + 1;
		for (const mark of layoutMarks(map.markers, { grouped: true, level })) {
			if (mark.kind === "bubble") {
				const modes = mark.ids.map(
					(id) => clusterRuleOf((byId.get(id) as CaseMarker).type).mode
				);
				expect(modes).toContain("spawn");
			}
		}
	});
});

describe("piles no zoom can split", () => {
	test("Cave of Spirits: Slayer, Heavy Jumper and Chaos Fog 1 are one pile at every zoom", () => {
		const map = labelCase("cave-of-spirits-campaign-1");
		const names = (mark: Mark) =>
			mark.ids.map((id) => map.markers.find((m) => m.id === id)?.label).sort();
		for (const grouped of [true, false]) {
			for (let level = 10; level <= MAX_ZOOM_LEVEL; level += 1) {
				const marks = layoutMarks(map.markers, { grouped, level });
				const pile = marks.find((mark) =>
					mark.ids.some(
						(id) => map.markers.find((m) => m.id === id)?.label === "Slayer"
					)
				);
				expect(pile).toBeDefined();
				if (level === MAX_ZOOM_LEVEL || !grouped) {
					expect(pile?.kind).toBe("pile");
					expect(names(pile as Mark)).toEqual([
						"Chaos Fog 1",
						"Heavy Jumper",
						"Slayer",
					]);
				}
				// A boss leads it.
				const lead = map.markers.find((m) => m.id === pile?.lead);
				expect(["Slayer", "Heavy Jumper"]).toContain(lead?.label ?? "");
			}
		}
	});

	test("the picked marker of a pile leads it", () => {
		const map = labelCase("cave-of-spirits-campaign-1");
		const fog = map.markers.find(
			(m) => m.label === "Chaos Fog 1"
		) as CaseMarker;
		const marks = layoutMarks(map.markers, {
			grouped: true,
			level: MAX_ZOOM_LEVEL,
			selectedId: fog.id,
		});
		const pile = marks.find((mark) => mark.ids.includes(fog.id));
		expect(pile?.kind).toBe("pile");
		expect(pile?.lead).toBe(fog.id);
		expect(pile?.picked).toBe(true);
	});

	test("Chamber of Vapor: six campaign bosses stack far out, stand apart up close", () => {
		const map = labelCase("chamber-of-vapor");
		const bosses = map.markers.filter(isBoss);
		expect(bosses.length).toBe(6);
		const far = layoutMarks(map.markers, {
			grouped: true,
			level: fitLevel(map, 1080),
		});
		const holding = far.filter((mark) =>
			mark.ids.some((id) => bosses.some((b) => b.id === id))
		);
		expect(holding.length).toBeLessThan(3);
		const near = layoutMarks(map.markers, {
			grouped: true,
			level: MAX_ZOOM_LEVEL,
		});
		for (const boss of bosses) {
			const mark = near.find((m) => m.ids.includes(boss.id));
			// Each boss leads its own pin or pile (two share their spot with a quest NPC).
			expect(mark?.lead).toBe(boss.id);
		}
	});
});
