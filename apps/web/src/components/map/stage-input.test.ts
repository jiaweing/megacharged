/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { PointerEvent as ReactPointerEvent } from "react";

import { stageInput } from "./stage-input";
import type { Gesture, Transform } from "./stage-model";

/*
 * Two fingers on the map: a pinch zooms round the spot under them from the
 * first move on, and two fingers that slide together pan the map.
 */

const target = { closest: () => null };

function setup() {
	/** The canvas, at the top left of the screen, and the pointers it holds. */
	const held = new Set<number>();
	const box = {
		contains: () => true,
		dataset: {} as Record<string, string>,
		getBoundingClientRect: () => ({ left: 0, top: 0 }),
		setPointerCapture: (id: number) => {
			held.add(id);
		},
	};
	const transform = { current: { s: 1, tx: 0, ty: 0 } as Transform };
	const gesture = {
		current: { moved: false, pinch: 0, startX: 0, startY: 0 } as Gesture,
	};
	const zoomAt = (cx: number, cy: number, factor: number): Transform => {
		const { s, tx, ty } = transform.current;
		const next = s * factor;
		const k = next / s;
		return { s: next, tx: cx - (cx - tx) * k, ty: cy - (cy - ty) * k };
	};
	const jump = (t: Transform) => {
		transform.current = t;
	};
	const input = stageInput({
		fitAll: () => transform.current,
		fly: jump,
		gesture,
		jump,
		pointers: { current: new Map() },
		report: () => undefined,
		size: { current: { h: 800, w: 400 } },
		stopFlight: () => undefined,
		swallowClick: { current: false },
		transform,
		zoomAt,
	});
	/** A finger's event; the first finger of a touch is the primary one. */
	const event = (
		type: string,
		id: number,
		x: number,
		y: number,
		isPrimary = id === 1
	) =>
		({
			button: 0,
			buttons: type === "pointerup" ? 0 : 1,
			clientX: x,
			clientY: y,
			currentTarget: box,
			isPrimary,
			pointerId: id,
			pointerType: "touch",
			target,
			timeStamp: 0,
			type,
		}) as unknown as ReactPointerEvent<HTMLDivElement>;
	return { event, held, input, transform };
}

/** Where a point of the map shows on screen. */
const onScreen = (t: Transform, x: number, y: number) => ({
	x: x * t.s + t.tx,
	y: y * t.s + t.ty,
});

describe("two fingers on the map", () => {
	test("fingers that slide together pan the map and do not zoom", () => {
		const { event, input, transform } = setup();
		input.onPointerDown(event("pointerdown", 1, 160, 400));
		input.onPointerDown(event("pointerdown", 2, 240, 400));
		// The browser sends one finger's move at a time.
		for (let i = 1; i <= 10; i += 1) {
			input.onPointerMove(event("pointermove", 2, 240 - i * 6, 400 - i * 6));
			input.onPointerMove(event("pointermove", 1, 160 - i * 6, 400 - i * 6));
		}
		const { s, tx, ty } = transform.current;
		expect(s).toBeCloseTo(1, 6);
		expect(tx).toBeCloseTo(-60, 6);
		expect(ty).toBeCloseTo(-60, 6);
	});

	test("a pinch counts from the touch down and keeps the spot under the fingers", () => {
		const { event, input, transform } = setup();
		input.onPointerDown(event("pointerdown", 1, 170, 400));
		input.onPointerDown(event("pointerdown", 2, 230, 400));
		input.onPointerMove(event("pointermove", 2, 290, 400));
		input.onPointerMove(event("pointermove", 1, 110, 400));
		// 60 px apart to 180 px: three times closer.
		expect(transform.current.s).toBeCloseTo(3, 6);
		// The spot that was between the fingers is still there.
		const spot = onScreen(transform.current, 200, 400);
		expect(spot.x).toBeCloseTo(200, 6);
		expect(spot.y).toBeCloseTo(400, 6);
	});

	test("lifting one finger of a pinch carries on as a drag, without a jump", () => {
		const { event, input, transform } = setup();
		input.onPointerDown(event("pointerdown", 1, 100, 400));
		input.onPointerDown(event("pointerdown", 2, 300, 400));
		input.onPointerMove(event("pointermove", 2, 310, 400));
		input.onPointerEnd(event("pointerup", 2, 310, 400));
		const before = { ...transform.current };
		input.onPointerMove(event("pointermove", 1, 130, 420));
		expect(transform.current.s).toBeCloseTo(before.s, 6);
		expect(transform.current.tx - before.tx).toBeCloseTo(30, 6);
		expect(transform.current.ty - before.ty).toBeCloseTo(20, 6);
	});
});

/*
 * The story map redraws its many pins, counts and area plates as it zooms. A
 * finger on one of them must not be lost with it.
 */
describe("fingers the map keeps", () => {
	test("both fingers of a pinch are held by the canvas", () => {
		const { event, held, input } = setup();
		input.onPointerDown(event("pointerdown", 1, 100, 400));
		expect(held.size).toBe(0);
		input.onPointerDown(event("pointerdown", 2, 300, 400));
		expect([...held].sort()).toEqual([1, 2]);
	});

	test("a finger whose lift was lost does not turn the next drag into a pinch", () => {
		const { event, input, transform } = setup();
		input.onPointerDown(event("pointerdown", 1, 100, 400));
		input.onPointerDown(event("pointerdown", 2, 300, 400));
		// Finger 2 lifts and the map never hears of it; finger 1 lifts.
		input.onPointerEnd(event("pointerup", 1, 100, 400));
		const before = { ...transform.current };
		// A new touch: one finger drags.
		input.onPointerDown(event("pointerdown", 3, 200, 400, true));
		input.onPointerMove(event("pointermove", 3, 220, 400));
		input.onPointerMove(event("pointermove", 3, 250, 430));
		expect(transform.current.s).toBeCloseTo(before.s, 6);
		expect(transform.current.tx - before.tx).toBeCloseTo(50, 6);
		expect(transform.current.ty - before.ty).toBeCloseTo(30, 6);
	});

	test("a mouse that let go outside the window stops dragging the map", () => {
		const { event, input, transform } = setup();
		const mouse = (type: string, x: number, y: number, buttons: number) =>
			({
				...event(type, 7, x, y, true),
				buttons,
				pointerType: "mouse",
			}) as ReturnType<typeof event>;
		input.onPointerDown(mouse("pointerdown", 100, 100, 1));
		input.onPointerMove(mouse("pointermove", 140, 100, 1));
		const after = { ...transform.current };
		expect(after.tx).toBeCloseTo(40, 6);
		// Back over the map with the button up: the map stays put.
		input.onPointerMove(mouse("pointermove", 200, 200, 0));
		input.onPointerMove(mouse("pointermove", 260, 260, 0));
		expect(transform.current).toEqual(after);
	});
});
