/// <reference types="bun" />
import { afterEach, beforeEach, expect, test } from "bun:test";
import { act, useRef } from "react";
import type { Root } from "react-dom/client";

import { installDom, type TestDom } from "@/test/dom";
import { usePanelScroll } from "./use-panel-scroll";

/* One scrolling box that shows the menu and the lists in turn. */

let dom: TestDom;
let root: Root;
let resized: (() => void) | undefined;
const realObserver = globalThis.ResizeObserver;

class FakeObserver {
	constructor(callback: () => void) {
		resized = callback;
	}
	disconnect() {
		resized = undefined;
	}
	observe() {
		// The test says when the box changes size.
	}
	unobserve() {
		// Not used.
	}
}

function Panel({ name, open = true }: { name: string; open?: boolean }) {
	const box = useRef<HTMLDivElement>(null);
	usePanelScroll(name, box);
	return open ? <div data-box ref={box} /> : null;
}

const show = (name: string, open?: boolean) =>
	act(async () => root.render(<Panel name={name} open={open} />));
const box = () => dom.container.querySelector("[data-box]") as HTMLElement;
const tell = (event: string) =>
	box().dispatchEvent(new dom.window.Event(event));
function scrollTo(place: number) {
	box().scrollTop = place;
	tell("scroll");
}

beforeEach(async () => {
	dom = installDom();
	globalThis.ResizeObserver = FakeObserver as unknown as typeof ResizeObserver;
	const { createRoot } = await import("react-dom/client");
	root = createRoot(dom.container);
	await show("/db");
});

afterEach(async () => {
	await act(async () => root.unmount());
	globalThis.ResizeObserver = realObserver;
});

test("a list opens at its top and the menu is where it was left", async () => {
	scrollTo(700);
	await show("/db/passives");
	expect(box().scrollTop).toBe(0);
	scrollTo(300);
	await show("/db");
	expect(box().scrollTop).toBe(700);
});

test("the place holds while the panel changes width", async () => {
	scrollTo(700);
	await show("/db/passives");
	await show("/db");
	scrollTo(475);
	resized?.();
	expect(box().scrollTop).toBe(700);
});

test("a reader who scrolls is not pulled back", async () => {
	scrollTo(700);
	await show("/db/passives");
	await show("/db");
	tell("wheel");
	scrollTo(500);
	resized?.();
	expect(box().scrollTop).toBe(500);
});

test("a phone list keeps its place behind an open record", async () => {
	await show("/db/passives");
	scrollTo(300);
	await show("/db/passives", false);
	await show("/db/passives", true);
	expect(box().scrollTop).toBe(300);
});

test("a list keeps its place when another map draws the screen anew", async () => {
	await show("/db/areas");
	scrollTo(300);
	await act(async () => root.unmount());
	const { createRoot } = await import("react-dom/client");
	root = createRoot(dom.container);
	await show("/db/areas");
	expect(box().scrollTop).toBe(300);
});
