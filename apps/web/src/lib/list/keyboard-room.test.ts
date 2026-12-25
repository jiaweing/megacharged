/// <reference types="bun" />
import { expect, test } from "bun:test";

import { keyboardPx } from "./keyboard-room";

test("says how much of the page a keyboard covers", () => {
	const view = { height: 500, offsetTop: 0, scale: 1 };
	expect(keyboardPx(800, view)).toBe(300);
	expect(keyboardPx(800, { ...view, offsetTop: 100 })).toBe(200);
});

test("a folding browser bar, a zoomed page and no keyboard are none", () => {
	expect(keyboardPx(800, { height: 800, offsetTop: 0, scale: 1 })).toBe(0);
	expect(keyboardPx(800, { height: 740, offsetTop: 0, scale: 1 })).toBe(0);
	expect(keyboardPx(800, { height: 400, offsetTop: 0, scale: 2 })).toBe(0);
});
