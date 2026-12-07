/// <reference types="bun" />
import { afterEach, describe, expect, test } from "bun:test";
import type { ReactNode } from "react";

import {
	fire,
	installDom,
	intersect,
	placeAt,
	type TestDom,
	wait,
} from "@/test/dom";

import { BOB, type FakeViewer, fakeViewer, OVERLORD } from "./records-fixtures";

/*
 * Phones: no hover, a tap selects, so the card in view turns live. The
 * picker follows the cards inside the panel's scroll container, picks the
 * mostly visible card closest to its middle once scrolling rests, drops
 * the live model at once on a scroll, and is off with reduced motion or
 * with a mouse.
 */

const dom: TestDom = installDom();
const { act, createElement, createRef } = await import("react");
const { createRoot } = await import("react-dom/client");
const { createInViewPicker, SETTLE_MS } = await import("./in-view");
const { LiveSceneContext } = await import("./live-scene");
const { liveSlotTaken } = await import("./live-slot");
const { RecordCollection } = await import("./record-collection");

const PHONE = "(hover: none) and (pointer: coarse)";
/** Longer than the settle time, so a pick has happened. */
const SETTLED = SETTLE_MS + 60;

let root: ReturnType<typeof createRoot> | undefined;

afterEach(async () => {
	await act(async () => root?.unmount());
	root = undefined;
	dom.container.replaceChildren();
	dom.media.clear();
});

function element(top: number): HTMLElement {
	const made = dom.document.createElement("div");
	placeAt(made, top, 100);
	dom.container.append(made);
	return made;
}

describe("the in-view picker", () => {
	test("picks the mostly visible card closest to the middle once scrolling rests", async () => {
		const panel = element(0);
		placeAt(panel, 0, 600);
		const picker = createInViewPicker(panel);
		const picks: string[] = [];
		const cards = [40, 250, 520].map((top) => element(top));
		for (const [i, card] of cards.entries()) {
			picker.watch(card, (picked) => picks.push(`${i}:${picked}`));
		}
		intersect(cards[0] as Element, 1);
		intersect(cards[1] as Element, 1);
		// Only a sliver of the third card shows, so it is never picked.
		intersect(cards[2] as Element, 0.3);
		expect(picks).toEqual([]);
		await wait(SETTLED);
		expect(picks).toEqual(["1:true"]);

		fire(panel, "scroll");
		expect(picks).toEqual(["1:true", "1:false"]);
		placeAt(cards[0] as Element, 230, 100);
		placeAt(cards[1] as Element, 440, 100);
		await wait(SETTLED);
		expect(picks.at(-1)).toBe("0:true");

		picker.dispose();
		expect(picks.at(-1)).toBe("0:false");
	});
});

/** A list of two bosses in a 600 px panel that is its scroll root. */
async function renderList(
	viewer: FakeViewer,
	{ touch }: { touch: boolean }
): Promise<HTMLElement> {
	dom.media.set(PHONE, touch);
	const panel = dom.document.createElement("section");
	placeAt(panel, 0, 600);
	dom.container.append(panel);
	const scrollRoot = createRef<HTMLElement>();
	(scrollRoot as { current: HTMLElement | null }).current = panel;
	const list: ReactNode = createElement(RecordCollection, {
		label: "Bosses",
		layout: "grid",
		onSelect: () => undefined,
		records: [BOB, OVERLORD],
		scrollRoot,
	});
	root = createRoot(panel);
	await act(() => {
		root?.render(
			createElement(LiveSceneContext.Provider, { value: viewer.live }, list)
		);
	});
	placeAt(cardOf("Bob"), 20, 200);
	placeAt(cardOf("Overlord"), 240, 200);
	return panel;
}

const cardOf = (name: string): HTMLElement =>
	[...dom.container.querySelectorAll("button")].find((b) =>
		b.textContent?.includes(name)
	) as HTMLElement;

/** Both cards come fully into view and scrolling rests. */
const bothInView = () =>
	act(async () => {
		intersect(cardOf("Bob"), 1);
		intersect(cardOf("Overlord"), 1);
		await wait(SETTLED);
	});

describe("record lists on a phone", () => {
	test("the card in view turns live, and a scroll lets go of it", async () => {
		const viewer = fakeViewer();
		const panel = await renderList(viewer, { touch: true });
		await bothInView();
		// Overlord's middle (340) is closer to the panel's (300) than Bob's (120).
		expect(viewer.mounted.map((m) => m.url)).toEqual([
			"/api/art/model/boss/overlord.glb?v=eeeeeeeeeeeeeeeeeeee",
		]);
		expect(liveSlotTaken()).toBe(true);
		await act(async () => {
			fire(panel, "scroll");
			await wait(1);
		});
		expect(viewer.disposed).toHaveLength(1);
		expect(liveSlotTaken()).toBe(false);
	});

	test("with reduced motion nothing turns live by itself", async () => {
		const viewer = fakeViewer();
		viewer.reduced = true;
		await renderList(viewer, { touch: true });
		await bothInView();
		expect(viewer.mounted).toHaveLength(0);
	});

	test("with a mouse there is no in-view pick, only hover", async () => {
		const viewer = fakeViewer();
		await renderList(viewer, { touch: false });
		await bothInView();
		expect(viewer.mounted).toHaveLength(0);
	});
});
