/// <reference types="bun" />
import { afterEach, beforeEach, expect, test } from "bun:test";
import { act } from "react";
import type { Root } from "react-dom/client";

import { fire, installDom, removeDom, type TestDom } from "@/test/dom";
import { SETTLED_MS, useLatePart } from "./use-late-part";

/* A button that stands in for a card whose code comes later. */

let dom: TestDom;
let root: Root;
let asked: number;
let offline: boolean;
let settle: (() => void) | undefined;
const realTimeout = globalThis.setTimeout;

const Card = () => <p>The card</p>;
const load = () => {
	asked += 1;
	return offline ? Promise.reject(new Error("offline")) : Promise.resolve(Card);
};

function StandIn() {
	const [Part, bring] = useLatePart(load);
	return Part ? (
		<Part />
	) : (
		<button onClick={bring} type="button">
			Open
		</button>
	);
}

const press = () =>
	act(async () =>
		fire(dom.container.querySelector("button") as HTMLElement, "click")
	);

beforeEach(async () => {
	dom = installDom();
	asked = 0;
	offline = false;
	settle = undefined;
	// The test says when the page has settled.
	globalThis.setTimeout = ((run: () => void, ms?: number) => {
		if (ms === SETTLED_MS) {
			settle = run;
			return 0;
		}
		return realTimeout(run, ms);
	}) as unknown as typeof setTimeout;
	const { createRoot } = await import("react-dom/client");
	root = createRoot(dom.container);
	await act(async () => root.render(<StandIn />));
});

afterEach(async () => {
	await act(async () => root.unmount());
	globalThis.setTimeout = realTimeout;
	removeDom();
});

test("the code comes once the page has settled, the card with a press", async () => {
	expect(asked).toBe(0);
	await act(async () => settle?.());
	expect(asked).toBe(1);
	expect(dom.container.textContent).toBe("Open");
	await press();
	expect(dom.container.textContent).toBe("The card");
});

test("a press before that brings the card at once", async () => {
	await press();
	expect(dom.container.textContent).toBe("The card");
});

test("a press offline does nothing and the next one asks again", async () => {
	offline = true;
	await press();
	expect(dom.container.textContent).toBe("Open");
	offline = false;
	await press();
	expect(dom.container.textContent).toBe("The card");
});
