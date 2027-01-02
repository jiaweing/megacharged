/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import type { StageMarker } from "@/lib/map/model";
import { UNIT } from "@/lib/map/zoom-level";
import {
	clearOfPanels,
	clearOfSidePanels,
	clearSideOf,
	drawBox,
	type Flight,
	flightAt,
	frameTransform,
	holds,
	inBox,
	landsFirst,
	markersBox,
	revealTransform,
	type SideIsland,
	visibleBox,
} from "./stage-fit";

import { FLY_MS, NO_INSETS, REVEAL_TILE_PX } from "./stage-model";

const marker = (id: string, x: number, y: number): StageMarker => ({
	cat: "monster",
	f: 0,
	g: "monster:slime",
	id,
	label: id,
	x,
	y,
});

describe("map view maths", () => {
	test("the box around picked markers, or none", () => {
		const markers = [
			marker("a", 2, 8),
			marker("b", 10, 4),
			marker("c", 50, 50),
		];
		expect(markersBox(markers, ["a", "b"])).toEqual({
			maxX: 10,
			maxY: 8,
			minX: 2,
			minY: 4,
		});
		expect(markersBox(markers, ["nope"])).toBeUndefined();
	});

	test("a box is framed in the free space, no closer than the cap", () => {
		const size = { h: 400, w: 800 };
		const pad = { bottom: 0, left: 200, right: 0, top: 0 };
		const view = frameTransform(
			{ maxX: 20, maxY: 10, minX: 0, minY: 0 },
			10,
			size,
			pad
		);
		// Free space 600 by 400: the box is 160 by 80 world pixels, height and width both allow 3.75.
		expect(view.s).toBeCloseTo(3.75);
		expect(view.tx + 10 * UNIT * view.s).toBeCloseTo(200 + 300);
		expect(view.ty + 5 * UNIT * view.s).toBeCloseTo(200);
		expect(
			frameTransform({ maxX: 20, maxY: 10, minX: 0, minY: 0 }, 1, size, pad).s
		).toBe(1);
	});

	test("revealing a spot zooms in to the reveal level and keeps it on screen", () => {
		const current = { s: 0.1, tx: 0, ty: 0 };
		const view = revealTransform(
			{ x: 500, y: 500 },
			current,
			{ h: 800, w: 800 },
			NO_INSETS
		);
		expect(view.s).toBe(REVEAL_TILE_PX / UNIT);
		const sx = 500 * UNIT * view.s + view.tx;
		const sy = 500 * UNIT * view.s + view.ty;
		expect(sx).toBeGreaterThanOrEqual(24);
		expect(sx).toBeLessThanOrEqual(776);
		expect(sy).toBeGreaterThanOrEqual(24);
		expect(sy).toBeLessThanOrEqual(776);
		// Already in view and close enough: nothing moves.
		expect(
			revealTransform({ x: 500, y: 500 }, view, { h: 800, w: 800 }, NO_INSETS)
		).toBe(view);
	});

	test("the drawn box is the screen and half a screen more each side", () => {
		// 2 world px per tile px: 16 screen px per tile; the screen is 400 by 200 px.
		const visible = visibleBox({ s: 2, tx: -160, ty: -80 }, { h: 200, w: 400 });
		expect(visible).toEqual({ maxX: 35, maxY: 17.5, minX: 10, minY: 5 });
		const drawn = drawBox(visible);
		expect(drawn).toEqual({ maxX: 47.5, maxY: 23.75, minX: -2.5, minY: -1.25 });
		expect(holds(drawn, visible)).toBe(true);
		// A pan of less than half a screen stays inside; more does not.
		const panned = visibleBox({ s: 2, tx: -340, ty: -80 }, { h: 200, w: 400 });
		expect(holds(drawn, panned)).toBe(true);
		const far = visibleBox({ s: 2, tx: -400, ty: -80 }, { h: 200, w: 400 });
		expect(holds(drawn, far)).toBe(false);
		expect(inBox(drawn, -2.5, 23.75)).toBe(true);
		expect(inBox(drawn, -2.6, 0)).toBe(false);
		expect(inBox(undefined, 1e9, -1e9)).toBe(true);
	});
});

describe("the layouts of a flight", () => {
	const size = { h: 823, w: 412 };
	const from = { s: 0.1, tx: 0, ty: 0 };
	// A tap on a pin of a far view: the map zooms in more than ten times.
	const zoomIn: Flight = {
		from,
		start: 1000,
		to: revealTransform({ x: 250, y: 500 }, from, size, NO_INSETS),
	};

	test("a flight starts where the map is and ends exactly on its landing", () => {
		expect(flightAt(zoomIn, 990)).toEqual(from);
		expect(flightAt(zoomIn, 1000)).toEqual(from);
		expect(flightAt(zoomIn, 1000 + FLY_MS)).toBe(zoomIn.to);
		const { s } = flightAt(zoomIn, 1100);
		expect(s).toBeGreaterThan(from.s);
		expect(s).toBeLessThan(zoomIn.to.s);
	});

	test("a layout that shows a frame later is made for where the map is", () => {
		expect(landsFirst(zoomIn, 1032, size)).toBe(false);
	});

	test("a layout that takes a slow phone most of the flight is made for the landing", () => {
		expect(landsFirst(zoomIn, 1216, size)).toBe(true);
		const zoomOut: Flight = { from: zoomIn.to, start: 1000, to: from };
		expect(landsFirst(zoomOut, 1032, size)).toBe(false);
		expect(landsFirst(zoomOut, 1300, size)).toBe(true);
	});

	test("a long pan keeps the pins on its way until the landing's box holds the screen", () => {
		const pan: Flight = {
			from: { s: 1, tx: 0, ty: 0 },
			start: 1000,
			to: { s: 1, tx: -4000, ty: 0 },
		};
		expect(landsFirst(pan, 1150, size)).toBe(false);
		expect(landsFirst(pan, 1250, size)).toBe(true);
	});
});

describe("the whole-area fit keeps clear of the panels on the bottom edge", () => {
	const frame = { bottom: 900, top: 64 };

	test("the fan content notice in the bottom corner lifts the fit's bottom edge to its top", () => {
		const notice = { bottom: 888, height: 70, top: 818 };
		expect(clearOfPanels(NO_INSETS, frame, [notice]).bottom).toBe(82);
	});

	test("a panel not on the bottom edge, a hidden one, and a bigger inset already there change nothing", () => {
		const high = { bottom: 400, height: 100, top: 300 };
		const hidden = { bottom: 0, height: 0, top: 0 };
		expect(clearOfPanels(NO_INSETS, frame, [high, hidden])).toEqual(NO_INSETS);
		const pad = { ...NO_INSETS, bottom: 120 };
		expect(
			clearOfPanels(pad, frame, [{ bottom: 888, height: 70, top: 818 }]).bottom
		).toBe(120);
	});

	test("never more than half the canvas", () => {
		const card = { bottom: 888, height: 700, top: 188 };
		expect(clearOfPanels(NO_INSETS, frame, [card]).bottom).toBe(418);
	});
});

describe("fits keep clear of the islands floating over the map", () => {
	const frame = { bottom: 900, left: 0, right: 1440, top: 0 };
	const island = (
		side: SideIsland["side"],
		left: number,
		top: number,
		width: number,
		height: number
	): SideIsland => ({
		bottom: top + height,
		height,
		left,
		right: left + width,
		side,
		top,
		width,
	});

	test("each inset grows to the inner edge of the islands on its edge", () => {
		const route = island("right", 1092, 72, 288, 480);
		const record = island("right", 1008, 72, 420, 816);
		const legend = island("left", 12, 72, 360, 816);
		const bar = island("top", 12, 12, 1416, 48);
		expect(
			clearOfSidePanels(NO_INSETS, frame, [route, record, legend, bar])
		).toEqual({ ...NO_INSETS, left: 372, right: 432, top: 60 });
	});

	test("a hidden island, one too big for the canvas, and a bigger inset already there change nothing", () => {
		const hidden = island("left", 12, 72, 0, 0);
		expect(clearOfSidePanels(NO_INSETS, frame, [hidden])).toBe(NO_INSETS);
		// A phone: the open route covers most of the map and the map stays put.
		const phone = { bottom: 844, left: 0, right: 390, top: 0 };
		expect(
			clearOfSidePanels(NO_INSETS, phone, [island("right", 40, 68, 288, 400)])
		).toBe(NO_INSETS);
		const pad = { ...NO_INSETS, right: 400 };
		expect(
			clearOfSidePanels(pad, frame, [island("right", 1124, 72, 256, 400)]).right
		).toBe(400);
	});

	test("an island names its edge, and no name means the right", () => {
		expect(clearSideOf("left")).toBe("left");
		expect(clearSideOf("top")).toBe("top");
		expect(clearSideOf("")).toBe("right");
		expect(clearSideOf(null)).toBe("right");
	});
});
