/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { type CaseName, labelCase } from "./fixtures/label-cases";
import {
	markObstacles,
	type PlacedLabels,
	pinNameSpots,
	placeMapLabels,
} from "./label-items";
import { estimateWidth, PIN_NAME, ZONE_NAME } from "./label-measure";
import {
	type Box,
	boxesMeet,
	LABEL_GAP_PX,
	type LabelItem,
	type LabelObstacle,
	type LabelSpot,
	placeLabels,
} from "./label-place";
import { rankOf } from "./marker-types";
import { layoutMarks, type Mark, type MarkPoint } from "./marks";
import type { StagePlace } from "./model";
import { levelRange, MAX_ZOOM_LEVEL } from "./zoom-level";

interface Run {
	marks: Mark[];
	placed: PlacedLabels;
}

/** Lays out a real map at one level the way the map does, names on unless told. */
function run(
	name: CaseName,
	level: number,
	options: { grouped?: boolean; names?: boolean; selectedId?: string } = {}
): Run {
	const map = labelCase(name);
	const { grouped = true, names = true, selectedId } = options;
	const marks = layoutMarks(map.markers, { grouped, level, selectedId });
	const placed = placeMapLabels({
		labelOf: (id) => map.markers.find((m) => m.id === id)?.label ?? "",
		level,
		marks,
		measure: estimateWidth,
		names,
		zones: map.zones.map((zone) => ({
			circle: zone.circle,
			id: zone.id,
			must: zone.id === selectedId,
			rank: rankOf(zone.kind === "safeZone" ? "safeArea" : "fogArea"),
			rings: zone.rings,
			room: zone.room,
			width: estimateWidth(zone.label, ZONE_NAME),
			x: zone.x,
			y: zone.y,
		})),
	});
	return { marks, placed };
}

/** Every name box placed, with what it belongs to. */
function nameBoxes({ marks, placed }: Run) {
	const boxes: { box: Box; id: string; owner?: string }[] = [];
	for (const [id, spot] of placed.pins) {
		boxes.push({
			box: spot,
			id: `pin:${id}`,
			owner: marks.find((m) => m.lead === id)?.id,
		});
	}
	for (const [id, spot] of placed.zones) {
		boxes.push({ box: spot, id: `zone:${id}` });
	}
	for (const [id, spot] of placed.places) {
		boxes.push({ box: spot, id: `place:${id}` });
	}
	return boxes;
}

/** Names that cover a name or a pin at some zoom of the level. */
function overlaps(result: Run, level: number): string[] {
	const range = levelRange(level);
	const names = nameBoxes(result);
	const obstacles = markObstacles(result.marks, level);
	const found: string[] = [];
	names.forEach((a, i) => {
		for (const b of names.slice(i + 1)) {
			if (boxesMeet(a.box, b.box, range)) {
				found.push(`${a.id} x ${b.id}`);
			}
		}
		for (const mark of obstacles) {
			if (mark.owner !== a.owner && boxesMeet(a.box, mark, range)) {
				found.push(`${a.id} x mark ${mark.owner}`);
			}
		}
	});
	return found;
}

const LEVELS = Array.from({ length: MAX_ZOOM_LEVEL - 7 }, (_, i) => i + 8);

describe("one placement for pin names, zone names and plates", () => {
	for (const name of [
		"overgrown-ruins-campaign-1",
		"temples-edge",
		"cave-of-spirits-campaign-1",
		"chamber-of-vapor",
		"corrupted-castle",
	] as const) {
		test(`${name}: no name covers a name or a pin, at every zoom, grouped or not`, () => {
			for (const level of LEVELS) {
				for (const grouped of [true, false]) {
					expect(overlaps(run(name, level, { grouped }), level)).toEqual([]);
				}
			}
		});
	}

	test("a placement holds over the whole level, checked at zooms inside it", () => {
		const level = 18;
		const result = run("temples-edge", level, { grouped: false });
		const range = levelRange(level);
		const names = nameBoxes(result);
		expect(names.length).toBeGreaterThan(5);
		for (let k = 0; k <= 8; k += 1) {
			const s = range.lo + ((range.hi - range.lo) * k) / 8.001;
			const rect = (b: Box) => ({
				x0: b.x * s + b.dx - b.hw,
				x1: b.x * s + b.dx + b.hw,
				y0: b.y * s + b.dy - b.hh,
				y1: b.y * s + b.dy + b.hh,
			});
			names.forEach((a, i) => {
				const p = rect(a.box);
				for (const b of names.slice(i + 1)) {
					const q = rect(b.box);
					const meet = p.x0 < q.x1 && q.x0 < p.x1 && p.y0 < q.y1 && q.y0 < p.y1;
					expect(meet).toBe(false);
				}
			});
		}
	});
});

describe("the known piles of names in the Part 2 shots", () => {
	test("Overgrown Ruins: fast travel point and quest Spirit no longer run into each other", () => {
		const map = labelCase("overgrown-ruins-campaign-1");
		const travel = map.markers.find((m) => m.type === "fastTravel");
		const spirit = map.markers.find((m) => m.label === "Quest: Spirit");
		expect(travel && spirit).toBeTruthy();
		// The zoom of the shot: 390 px wide, ten times the fit.
		const result = run("overgrown-ruins-campaign-1", 18, { grouped: false });
		expect(result.placed.pins.has(spirit?.id ?? "")).toBe(true);
		expect(overlaps(result, 18)).toEqual([]);
	});

	test("Temple's Edge: trader Spirit and quest Luna no longer run into each other", () => {
		const map = labelCase("temples-edge");
		const luna = map.markers.find(
			(m) => m.label === "Quest: Luna" && Math.abs(m.x - 88) < 2
		);
		expect(luna).toBeDefined();
		for (const level of [16, 17, 18, 19, 20]) {
			const result = run("temples-edge", level, { grouped: false });
			expect(result.placed.pins.has(luna?.id ?? "")).toBe(true);
			expect(overlaps(result, level)).toEqual([]);
		}
	});
});

describe("priority", () => {
	test("a name is left out only when each of its spots is taken by a more important name or by a pin", () => {
		const map = labelCase("temples-edge");
		for (const level of [14, 16, 18]) {
			const result = run("temples-edge", level, { grouped: false });
			const range = levelRange(level);
			const obstacles = markObstacles(result.marks, level);
			const placedNames = nameBoxes(result);
			const rankOfName = (id: string) => {
				const marker = map.markers.find((m) => `pin:${m.id}` === id);
				return marker ? rankOf(marker.type) : Number.NEGATIVE_INFINITY;
			};
			for (const mark of result.marks) {
				if (mark.kind === "bubble" || result.placed.pins.has(mark.lead)) {
					continue;
				}
				const marker = map.markers.find((m) => m.id === mark.lead);
				const width = estimateWidth(marker?.label ?? "", PIN_NAME);
				for (const spot of pinNameSpots(mark, width, level)) {
					const byName = placedNames.some(
						(other) =>
							rankOfName(other.id) <= mark.rank &&
							boxesMeet(spot, other.box, range, LABEL_GAP_PX)
					);
					const byPin = obstacles.some(
						(o) => o.owner !== mark.id && boxesMeet(spot, o, range)
					);
					expect(byName || byPin).toBe(true);
				}
			}
		}
	});

	test("the order of the input does not change the result", () => {
		const level = 17;
		const map = labelCase("temples-edge");
		const marks = layoutMarks(map.markers, { grouped: false, level });
		const input = {
			labelOf: (id: string) =>
				map.markers.find((m) => m.id === id)?.label ?? "",
			level,
			measure: estimateWidth,
			names: true,
			zones: [],
		};
		const a = placeMapLabels({ ...input, marks });
		const b = placeMapLabels({ ...input, marks: [...marks].reverse() });
		expect([...b.pins.entries()].sort()).toEqual([...a.pins.entries()].sort());
	});

	test("the picked marker's name always shows, even the least important in a crowd", () => {
		const map = labelCase("temples-edge");
		const chests = map.markers.filter((m) => m.type === "chest");
		const trader = map.markers.find((m) => m.type === "trader");
		for (const picked of [...chests, trader]) {
			for (const level of [10, 14, 18]) {
				const result = run("temples-edge", level, { selectedId: picked?.id });
				expect(result.placed.pins.has(picked?.id ?? "")).toBe(true);
			}
		}
	});

	test("with pin names off only the picked pin is named", () => {
		const map = labelCase("temples-edge");
		const luna = map.markers.find((m) => m.label === "Quest: Luna");
		const result = run("temples-edge", 18, {
			names: false,
			selectedId: luna?.id,
		});
		expect([...result.placed.pins.keys()]).toEqual([luna?.id ?? ""]);
	});
});

describe("zones and pins share one space", () => {
	test("a zone's name moves or steps back for pin names, never under them", () => {
		let moved = 0;
		for (const level of LEVELS) {
			const off = run("temples-edge", level, { names: false });
			const on = run("temples-edge", level, { names: true });
			for (const [id, spot] of off.placed.zones) {
				const now = on.placed.zones.get(id);
				if (spot.side === "point" && now?.side !== "point") {
					moved += 1;
				}
			}
			expect(overlaps(on, level)).toEqual([]);
		}
		expect(moved).toBeGreaterThan(0);
	});
});

describe("a name that may lie over counts", () => {
	const range = { hi: 1.19, lo: 1 };
	const spot = (x: number, grade?: number): LabelSpot => ({
		dx: 0,
		dy: 0,
		grade,
		hh: 10,
		hw: 20,
		side: "ground",
		x,
		y: 0,
	});
	const count: LabelObstacle = {
		dx: 0,
		dy: 0,
		hh: 8,
		hw: 8,
		owner: "count",
		soft: 1,
		x: 0,
		y: 0,
	};
	const plate = (id: string, spots: LabelSpot[], rank = 0): LabelItem => ({
		id,
		over: 1,
		rank,
		spots,
	});

	test("moves off the count when another of its spots is clear of everything", () => {
		const placed = placeLabels(
			[plate("place:a", [spot(0), spot(100)])],
			[count],
			range
		);
		expect(placed.get("place:a")?.x).toBe(100);
	});

	test("stays on the count rather than cost another name its only spot", () => {
		const placed = placeLabels(
			[
				plate("place:a", [spot(0), spot(100)]),
				plate("place:b", [spot(100)], 1),
			],
			[count],
			range
		);
		expect(placed.get("place:a")?.x).toBe(0);
		expect(placed.get("place:b")?.x).toBe(100);
	});

	test("stays on the count rather than show less of its name", () => {
		const placed = placeLabels(
			[plate("place:a", [spot(0), spot(100, 1)])],
			[count],
			range
		);
		expect(placed.get("place:a")?.x).toBe(0);
	});

	test("a name that may not lie over counts is never put on one", () => {
		const placed = placeLabels(
			[{ id: "pin:a", rank: 0, spots: [spot(0)] }],
			[count],
			range
		);
		expect(placed.has("pin:a")).toBe(false);
	});
});

describe("story map plates", () => {
	/** An area whose ground is its whole box, as the import traces it. */
	const place = (
		code: number,
		x: number,
		name: string,
		size = { h: 40, w: 30 }
	): StagePlace => ({
		code,
		ground: {},
		h: size.h,
		name,
		outline: [[x, 10, x + size.w, 10, x + size.w, 10 + size.h, x, 10 + size.h]],
		param: `area-${code}`,
		w: size.w,
		x,
		y: 10,
	});
	const plates = (
		places: StagePlace[],
		level: number,
		marks: Mark[] = []
	): PlacedLabels =>
		placeMapLabels({
			labelOf: () => "",
			level,
			marks,
			measure: estimateWidth,
			names: false,
			places,
			zones: [],
		});

	test("plates of areas side by side never cover each other, and each sits on its own ground", () => {
		const places = [
			place(2, 0, "Temple's Edge"),
			place(7, 32, "Temple Interior"),
		];
		for (const level of [2, 4, 6, 8, 12]) {
			const placed = plates(places, level);
			const a = placed.places.get("area-2");
			const b = placed.places.get("area-7");
			expect(a).toBeDefined();
			expect(b).toBeDefined();
			if (a && b) {
				expect(boxesMeet(a, b, levelRange(level))).toBe(false);
				expect(a.x).toBeLessThan(30);
				expect(b.x).toBeGreaterThan(32);
			}
		}
	});

	test("an area with no traced ground gets no plate: nothing is drawn where the data has no shape", () => {
		const { outline: _, ...bare } = place(3, 0, "Overgrown Ruins");
		expect(plates([bare], 8).places.size).toBe(0);
	});

	test("a plate goes around the pins on its area's ground when there is room", () => {
		const area = place(4, 0, "Tangled Tunnels");
		const level = 12;
		const marks = layoutMarks(
			[
				{ cat: "boss", id: "top", type: "boss", x: 15, y: 14 },
				{ cat: "boss", id: "middle", type: "boss", x: 15, y: 30 },
			],
			{ grouped: false, level }
		);
		const spot = plates([area], level, marks).places.get("area-4");
		expect(spot?.side).toBe("ground");
		const range = levelRange(level);
		for (const mark of markObstacles(marks, level)) {
			expect(boxesMeet(spot as Box, mark, range)).toBe(false);
		}
	});

	test("a small area all under its own pins still shows its number, covering a pin but never the picked one", () => {
		const area = place(7, 0, "Temple Interior", { h: 6, w: 6 });
		const level = 4;
		const points: MarkPoint[] = [
			{ cat: "boss", id: "boss", type: "boss", x: 3, y: 13 },
			{ cat: "quest", id: "quest", type: "questGiver", x: 3, y: 16 },
		];
		const marks = layoutMarks(points, { grouped: false, level });
		const spot = plates([area], level, marks).places.get("area-7");
		expect(spot?.side).toBe("cover");
		expect(spot?.form).toBe("code");
		expect(spot?.x).toBeGreaterThan(0);
		expect(spot?.x).toBeLessThan(6);
		expect(spot?.y).toBeGreaterThan(10);
		expect(spot?.y).toBeLessThan(16);
		// The picked pin is never covered.
		const picked = layoutMarks(points, {
			grouped: false,
			level,
			selectedId: "boss",
		});
		const range = levelRange(level);
		const kept = plates([area], level, picked).places.get("area-7");
		const pickedBoxes = markObstacles(picked, level).filter(
			(mark) => mark.owner === "boss"
		);
		expect(pickedBoxes).toHaveLength(1);
		for (const mark of pickedBoxes) {
			expect(kept && boxesMeet(kept, mark, range)).toBeFalsy();
		}
	});
});
