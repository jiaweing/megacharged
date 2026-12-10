/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { distanceToShape } from "@mocodb/game-data/geometry/ring";

import { areaField, groundRoom, inHull } from "./area-field";
import { campaignCase } from "./fixtures/campaign-case";
import {
	markObstacles,
	PLATE_COVER_UP_TO,
	PLATE_OVER,
	placeMapLabels,
} from "./label-items";
import { estimateWidth } from "./label-measure";
import { boxesMeet } from "./label-place";
import { layoutMarks } from "./marks";
import type { StagePlace } from "./model";
import { PLATE_HALF_HEIGHT_PX } from "./plate-spots";
import { levelRange, MAX_ZOOM_LEVEL, zoomLevel } from "./zoom-level";

/*
 * The Dragonling World story map of the real 14.4.0 import
 * (fixtures/campaign-14.4.0.json): every area drawn as its ground at its
 * place, named on its own ground, every in-between and the final area there.
 */

const { points, stage } = campaignCase();
const places = stage.places ?? [];
const byCode = (code: number): StagePlace => {
	const found = places.find((place) => place.code === code);
	if (!found) {
		throw new Error(`no area ${code}`);
	}
	return found;
};
const fieldOf = (place: StagePlace) => {
	const field = areaField(place.outline ?? []);
	if (!field) {
		throw new Error(`area ${place.code} has no ground`);
	}
	return field;
};
const fields = new Map(places.map((place) => [place.code, fieldOf(place)]));

/** Share of a plate's box (9 by 3 points) on other areas' outlines. */
const onOthers = (
	place: StagePlace,
	spot: {
		dx: number;
		dy: number;
		hh: number;
		hw: number;
		x: number;
		y: number;
	},
	tilePx: number
): number => {
	let hits = 0;
	for (let j = 0; j < 3; j += 1) {
		for (let i = 0; i < 9; i += 1) {
			const x =
				spot.x + (spot.dx + spot.hw * (((i + 0.5) / 9) * 2 - 1)) / tilePx;
			const y =
				spot.y + (spot.dy + spot.hh * (((j + 0.5) / 3) * 2 - 1)) / tilePx;
			const other = places.some(
				(p) => p !== place && inHull(fields.get(p.code) ?? fieldOf(p), x, y)
			);
			hits += Number(other);
		}
	}
	return hits / 27;
};

/** Zooms from the whole story map on a phone (under 1 px a tile) to the closest. */
const LEVELS = [zoomLevel(0.75), zoomLevel(1.4), 8, 10, 12, 14, 16, 18];

describe("Dragonling World story map, 14.4.0", () => {
	test("all 11 areas with the game's number, name and place in the story", () => {
		expect(
			places.map((place) => [place.code, place.name, place.order, place.role])
		).toEqual([
			[1, "Landing Zone", 1, "main"],
			[2, "Temple's Edge", 2, "main"],
			[3, "Overgrown Ruins", 4, "main"],
			[4, "Tangled Tunnels", 6, "main"],
			[5, "Sanctum Gardens", 8, "main"],
			[6, "Hall Of Idols", 9, "main"],
			[7, "Temple Interior", 3, "between"],
			[8, "Corrupt Spirit Chamber", 5, "between"],
			[9, "Ancestral Flame", 7, "between"],
			[10, "Chamber Of Vapor", 11, "final"],
			[11, "Cave Of Spirits", 10, "main"],
		]);
	});

	test("every area has its outline, inside its box, as the campaign layout places it", () => {
		for (const place of places) {
			const field = fields.get(place.code);
			expect(field).toBeDefined();
			if (!field) {
				continue;
			}
			expect(field.x0).toBeGreaterThanOrEqual(place.x);
			expect(field.y0).toBeGreaterThanOrEqual(place.y);
			expect(field.x0 + field.w).toBeLessThanOrEqual(place.x + place.w);
			expect(field.y0 + field.h).toBeLessThanOrEqual(place.y + place.h);
		}
		// The story map lies flipped top to bottom from the worlds json's frame, as in the game
		// (./story-shift.ts): Landing Zone at the bottom left, Cave of Spirits at the top right.
		expect(byCode(1)).toMatchObject({ h: 128, w: 184, x: 18, y: 428 });
		expect(byCode(11)).toMatchObject({ h: 160, w: 140, x: 294, y: 18 });
		expect(stage.width).toBe(502);
		expect(stage.height).toBe(579);
	});

	test("Landing Zone, where the story starts, lies below Cave of Spirits, every area inside the map", () => {
		const start = byCode(1);
		const cave = byCode(11);
		expect(start.y).toBeGreaterThan(cave.y + cave.h);
		const startField = fieldOf(start);
		const caveField = fieldOf(cave);
		expect(startField.y0).toBeGreaterThan(caveField.y0 + caveField.h);
		for (const place of places) {
			expect(place.x).toBeGreaterThanOrEqual(0);
			expect(place.y).toBeGreaterThanOrEqual(0);
			expect(place.x + place.w).toBeLessThanOrEqual(stage.width);
			expect(place.y + place.h).toBeLessThanOrEqual(stage.height);
			expect(place.ground.flipped).toBe(true);
		}
	});

	test("faces the way the game's campaign map does: Landing Zone and Hall of Idols left, Cave of Spirits right", () => {
		const middle = (place: StagePlace) => place.x + place.w / 2;
		const centre = stage.width / 2;
		expect(middle(byCode(1))).toBeLessThan(centre);
		expect(middle(byCode(6))).toBeLessThan(centre);
		expect(middle(byCode(11))).toBeGreaterThan(centre);
		expect(middle(byCode(6))).toBeLessThan(middle(byCode(11)));
	});

	test("each label point is on its own area's ground and on no other area's", () => {
		for (const place of places) {
			const { label } = place;
			expect(label).toBeDefined();
			if (!label) {
				continue;
			}
			expect(distanceToShape(label, place.outline ?? [])).toBeGreaterThan(5);
			for (const other of places) {
				if (other !== place) {
					expect(
						groundRoom(
							fields.get(other.code) ?? fieldOf(other),
							label.x,
							label.y
						)
					).toBe(0);
				}
			}
		}
	});

	test("the game's name spot of each area is off its ground: the plate must not go there", () => {
		for (const place of places) {
			const spot = place.nameSpot;
			expect(spot).toBeDefined();
			if (spot) {
				expect(distanceToShape(spot, place.outline ?? [])).toBeLessThan(0);
			}
		}
	});

	test("11 paths, each from a gate on one area's ground to a gate on the other's", () => {
		const routes = stage.routes ?? [];
		expect(routes).toHaveLength(11);
		for (const { from, points: ends, to } of routes) {
			const [a, b] = [places[from], places[to]];
			if (!(a && b)) {
				throw new Error("route to no place");
			}
			expect(distanceToShape(ends[0], a.outline ?? [])).toBeGreaterThan(-1);
			expect(distanceToShape(ends[1], b.outline ?? [])).toBeGreaterThan(-1);
			expect(
				Math.hypot(ends[0].x - ends[1].x, ends[0].y - ends[1].y)
			).toBeLessThan(40.4);
		}
	});

	test("at every zoom each plate is anchored on its own area's ground, clear of other plates, of every pin and of counts it may not cover", () => {
		for (const level of [...LEVELS, MAX_ZOOM_LEVEL]) {
			const range = levelRange(level);
			const marks = layoutMarks(points, { grouped: true, level });
			const placed = placeMapLabels({
				labelOf: () => "",
				level,
				marks,
				measure: estimateWidth,
				names: false,
				places,
				zones: [],
			}).places;
			const spots = [...placed.entries()];
			for (const [param, spot] of spots) {
				const place = places.find((p) => p.param === param);
				const field = place ? fields.get(place.code) : undefined;
				if (!(place && field)) {
					throw new Error(`plate of no area: ${param}`);
				}
				expect(groundRoom(field, spot.x, spot.y)).toBeGreaterThan(0);
				// A number alone is 3 px inside the ground at least, the anchor of a plate over the
				// edge 1.5 px, where the area has such ground
				// (a cover may go to the edge tiles when other plates hold the deep ground).
				const depth = spot.side === "edge" ? 1.5 : 3;
				if (
					(spot.side === "centre" || spot.side === "edge") &&
					Math.max(...field.edge) * range.lo >= depth
				) {
					expect(
						groundRoom(field, spot.x, spot.y) * range.lo
					).toBeGreaterThanOrEqual(depth);
				}
				if (spot.side === "ground") {
					const hw = (spot.hw * 0.8) / range.lo;
					const hh = (PLATE_HALF_HEIGHT_PX * 0.8) / range.lo;
					expect(inHull(field, spot.x - hw, spot.y)).toBe(true);
					expect(inHull(field, spot.x + hw, spot.y)).toBe(true);
					expect(inHull(field, spot.x, spot.y - hh)).toBe(true);
					expect(inHull(field, spot.x, spot.y + hh)).toBe(true);
				}
				// Over its area's edge, a plate lies half on other areas' ground at most.
				if (spot.side === "edge") {
					expect(onOthers(place, spot, range.lo)).toBeLessThanOrEqual(0.5);
				}
				// A plate goes over counts only; a number with no other spot (cover) over
				// pins too, never the picked one.
				const may = spot.side === "cover" ? PLATE_COVER_UP_TO : PLATE_OVER;
				for (const mark of markObstacles(marks, level)) {
					if (!(mark.soft && mark.soft <= may)) {
						expect(boxesMeet(spot, mark, range)).toBe(false);
					}
				}
			}
			spots.forEach(([, a], i) => {
				for (const [, b] of spots.slice(i + 1)) {
					expect(boxesMeet(a, b, range)).toBe(false);
				}
			});
		}
	});

	test("on every zoom level, from a 390 phone zoomed all the way out to the closest, no two plates meet", () => {
		// A phone's fit is about 0.55 px a tile and the map zooms out to 0.55 of its fit, so the
		// farthest a phone gets is about 0.3 px a tile: below the first of LEVELS. Every level from
		// 0.25 px a tile in, none skipped, so Temple's Edge and Temple Interior (and every other
		// pair) never share a spot at a level the list above steps over.
		for (let level = zoomLevel(0.25); level <= MAX_ZOOM_LEVEL; level += 1) {
			const range = levelRange(level);
			const spots = [
				...placeMapLabels({
					labelOf: () => "",
					level,
					marks: layoutMarks(points, { grouped: true, level }),
					measure: estimateWidth,
					names: false,
					places,
					zones: [],
				}).places.entries(),
			];
			spots.forEach(([pa, a], i) => {
				for (const [pb, b] of spots.slice(i + 1)) {
					expect(
						boxesMeet(a, b, range) ? `${pa} meets ${pb} at level ${level}` : ""
					).toBe("");
				}
			});
		}
	});

	test("a plate lies over a count only where it has no clear spot: none from 4 px a tile up, one whole plate at the 1440 wide fit", () => {
		/** Plates over a count at a level, by form. */
		const onCounts = (level: number) => {
			const range = levelRange(level);
			const marks = layoutMarks(points, { grouped: true, level });
			const obstacles = markObstacles(marks, level);
			const placed = placeMapLabels({
				labelOf: () => "",
				level,
				marks,
				measure: estimateWidth,
				names: false,
				places,
				zones: [],
			}).places;
			const over = [...placed.values()].filter((spot) =>
				obstacles.some((mark) => boxesMeet(spot, mark, range))
			);
			return {
				code: over.filter((spot) => spot.form === "code").length,
				full: over.filter((spot) => spot.form === "full").length,
			};
		};
		for (let level = zoomLevel(4); level <= MAX_ZOOM_LEVEL; level += 1) {
			expect(onCounts(level)).toEqual({ code: 0, full: 0 });
		}
		// From 2.83 to 4 px a tile Ancestral Flame's whole plate lies over a count of its
		// own ground: a whole plate there ranks above its number alone in the clear.
		expect(onCounts(zoomLevel(2.83))).toEqual({ code: 0, full: 1 });
		expect(onCounts(zoomLevel(3.37))).toEqual({ code: 0, full: 1 });
		// 1.3 px a tile, about the fit at 1440 by 900: the in-between numbers, the final one and
		// Hall Of Idols' number sit on their own small areas' counts; no whole plate covers one.
		expect(onCounts(zoomLevel(1.3))).toEqual({ code: 4, full: 0 });
	});

	test("at every zoom, every area is named or numbered on its ground, in-between and final ones too", () => {
		for (const level of [...LEVELS, MAX_ZOOM_LEVEL]) {
			const placed = placeMapLabels({
				labelOf: () => "",
				level,
				marks: layoutMarks(points, { grouped: true, level }),
				measure: estimateWidth,
				names: false,
				places,
				zones: [],
			}).places;
			const shown = places.filter((place) => placed.has(place.param));
			// Closer than the fit, an area off screen still has its plate: placement covers the whole map.
			expect(shown.map((place) => place.code)).toEqual(
				places.map((place) => place.code)
			);
		}
	});

	test("names: at 1.3 px a tile 7 of the 11 areas show their name, all 11 from 2.83 px a tile up", () => {
		const named = (tilePx: number) => {
			const level = zoomLevel(tilePx);
			const placed = placeMapLabels({
				labelOf: () => "",
				level,
				marks: layoutMarks(points, { grouped: true, level }),
				measure: estimateWidth,
				names: false,
				places,
				zones: [],
			}).places;
			return places
				.filter((place) => placed.get(place.param)?.form === "full")
				.map((place) => place.code);
		};
		// 1.3 px a tile: the fit of the whole map at 1440 by 900, and one zoom step in on a 390 phone.
		// 7, 9 and 10 are hardly bigger than their own boss there, between other areas' pins, and
		// Hall Of Idols' plate has no clear spot on the flipped map at exactly this zoom: numbers only.
		expect(named(1.3)).toEqual([1, 2, 3, 4, 5, 8, 11]);
		// 0.77 px a tile: the fit on a 390 phone, where a plate keeps on the map's box: 4 named.
		expect(named(0.77)).toEqual([2, 3, 6, 11]);
		for (const level of [
			zoomLevel(2.83),
			8,
			10,
			12,
			14,
			16,
			18,
			MAX_ZOOM_LEVEL,
		]) {
			expect(named(levelRange(level).lo)).toEqual(
				places.map((place) => place.code)
			);
		}
	});
});
