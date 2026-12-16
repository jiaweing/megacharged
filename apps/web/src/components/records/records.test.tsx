/// <reference types="bun" />
import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import type { EntitySummary } from "@mocodb/game-data/api";
import type { ReactNode } from "react";

import { fire, installDom, type TestDom, wait } from "@/test/dom";

import {
	BARE,
	BOB,
	type FakeViewer,
	fakeViewer,
	ICON_ONLY,
	OVERLORD,
} from "./records-fixtures";

/*
 * The record row, grid card and list in a small DOM (linkedom): the still
 * shows with its reserved square and blur, hover and keyboard focus turn
 * the model live through the app's one live slot, leaving or blurring
 * releases it, reduced motion stops the turn, and records without a model
 * keep their 2D art. The viewer is a fake that records what was asked.
 */

const dom: TestDom = installDom();
const { act, createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { LiveSceneContext } = await import("./live-scene");
const { liveSlotTaken } = await import("./live-slot");
const { RecordCard } = await import("./record-card");
const { RecordCollection } = await import("./record-collection");
const { RecordRow } = await import("./record-row");
const { HOVER_DELAY_MS } = await import("./use-live-trigger");

let root: ReturnType<typeof createRoot> | undefined;

async function render(ui: ReactNode, viewer: FakeViewer): Promise<void> {
	root = createRoot(dom.container);
	await act(() => {
		root?.render(
			createElement(LiveSceneContext.Provider, { value: viewer.live }, ui)
		);
	});
}

const button = (name: string): HTMLButtonElement => {
	const found = [...dom.container.querySelectorAll("button")].find((b) =>
		b.textContent?.includes(name)
	);
	if (!found) {
		throw new Error(`no card named ${name}`);
	}
	return found as HTMLButtonElement;
};
const mediaOf = (name: string): HTMLElement =>
	button(name).querySelector(".moco-record-media") as HTMLElement;

const hover = async (name: string) => {
	await act(async () => {
		fire(button(name), "pointerover", {
			pointerType: "mouse",
			relatedTarget: dom.document.body,
		});
		await wait(HOVER_DELAY_MS + 40);
	});
};
const leave = async (name: string) => {
	await act(async () => {
		fire(button(name), "pointerout", {
			pointerType: "mouse",
			relatedTarget: dom.document.body,
		});
		await wait(5);
	});
};
const focus = async (name: string) => {
	await act(async () => {
		fire(button(name), "focusin");
		await wait(5);
	});
};
const blur = async (name: string) => {
	await act(async () => {
		fire(button(name), "focusout", { relatedTarget: dom.document.body });
		await wait(5);
	});
};

beforeAll(() => {
	dom.document.documentElement.dataset.api = "https://api.example.test";
});

afterEach(async () => {
	await act(async () => root?.unmount());
	root = undefined;
});

describe("the still", () => {
	test("shows in a reserved square with its blur, colour and both sizes", async () => {
		await render(createElement(RecordRow, { record: BOB }), fakeViewer());
		const media = mediaOf("Bob");
		expect(media.className).toContain("aspect-square");
		expect(media.dataset.media).toBe("still");
		expect(media.dataset.live).toBe("off");
		const style = media.getAttribute("style") ?? "";
		expect(style).toContain("--record-still-color:#b6385b");
		expect(style).toContain('--record-still-blur:url("data:image/webp');
		const still = media.querySelector("img.moco-record-still");
		expect(still?.getAttribute("src")).toBe(
			"https://api.example.test/api/art/still/boss/bob/1x.webp?v=cccccccccccccccccccc"
		);
		// React writes srcSet; linkedom keeps the case a browser would drop.
		const srcSet = [...(still?.attributes ?? [])].find(
			(attribute) => attribute.name.toLowerCase() === "srcset"
		);
		expect(srcSet?.value).toBe(
			"https://api.example.test/api/art/still/boss/bob/1x.webp?v=cccccccccccccccccccc 256w, https://api.example.test/api/art/still/boss/bob/2x.webp?v=dddddddddddddddddddd 512w"
		);
		expect(still?.getAttribute("width")).toBe("256");
		expect(still?.getAttribute("height")).toBe("256");
		expect(media.querySelector(".moco-record-live")).not.toBeNull();
		// The blur stays until the still has loaded.
		expect(media.hasAttribute("data-loaded")).toBe(false);
		await act(async () => {
			fire(still as Element, "load");
			await wait(1);
		});
		expect(mediaOf("Bob").hasAttribute("data-loaded")).toBe(true);
	});

	test("a still that fails to load gives way to the 2D art", async () => {
		await render(createElement(RecordCard, { record: BOB }), fakeViewer());
		await act(async () => {
			fire(mediaOf("Bob").querySelector("img") as Element, "error");
			await wait(1);
		});
		const media = mediaOf("Bob");
		expect(media.dataset.media).toBe("art");
		expect(media.querySelector("img")?.getAttribute("src")).toContain(
			"/api/art/icon/boss/bob/256.webp"
		);
		expect(media.querySelector(".moco-record-live")).toBeNull();
	});
});

describe("the live model", () => {
	test("hover turns it live after a short rest, leaving releases it", async () => {
		const viewer = fakeViewer();
		await render(createElement(RecordRow, { record: BOB }), viewer);
		await hover("Bob");
		expect(viewer.mounted).toEqual([
			{
				options: { motion: true, onContext: expect.any(Function) },
				url: "https://api.example.test/api/art/model/boss/bob.glb?v=bbbbbbbbbbbbbbbbbbbb",
			},
		]);
		expect(mediaOf("Bob").dataset.live).toBe("on");
		expect(
			mediaOf("Bob").querySelector(".moco-record-live canvas")
		).not.toBeNull();
		expect(liveSlotTaken()).toBe(true);
		await leave("Bob");
		expect(viewer.disposed).toHaveLength(1);
		expect(mediaOf("Bob").dataset.live).toBe("off");
		expect(mediaOf("Bob").querySelector("canvas")).toBeNull();
		expect(liveSlotTaken()).toBe(false);
	});

	test("the still comes back while the WebGL context is lost", async () => {
		const viewer = fakeViewer();
		await render(createElement(RecordRow, { record: BOB }), viewer);
		await hover("Bob");
		const tell = viewer.mounted[0]?.options.onContext;
		await act(async () => tell?.(false));
		expect(mediaOf("Bob").dataset.live).toBe("off");
		await act(async () => tell?.(true));
		expect(mediaOf("Bob").dataset.live).toBe("on");
		await leave("Bob");
		expect(viewer.disposed).toHaveLength(1);
		expect(liveSlotTaken()).toBe(false);
	});

	test("a pointer that only passes over loads nothing", async () => {
		const viewer = fakeViewer();
		await render(createElement(RecordRow, { record: BOB }), viewer);
		await act(async () => {
			fire(button("Bob"), "pointerover", { pointerType: "mouse" });
			await wait(HOVER_DELAY_MS / 3);
			fire(button("Bob"), "pointerout", {
				pointerType: "mouse",
				relatedTarget: dom.document.body,
			});
			await wait(HOVER_DELAY_MS);
		});
		expect(viewer.mounted).toHaveLength(0);
	});

	test("a touch does not turn it live (on a phone a tap selects)", async () => {
		const viewer = fakeViewer();
		await render(createElement(RecordRow, { record: BOB }), viewer);
		await act(async () => {
			fire(button("Bob"), "pointerover", { pointerType: "touch" });
			await wait(HOVER_DELAY_MS + 40);
		});
		expect(viewer.mounted).toHaveLength(0);
	});

	test("keyboard focus turns it live, moving focus away releases it", async () => {
		const viewer = fakeViewer();
		await render(createElement(RecordCard, { record: BOB }), viewer);
		await focus("Bob");
		expect(mediaOf("Bob").dataset.live).toBe("on");
		await blur("Bob");
		expect(viewer.disposed).toHaveLength(1);
		expect(mediaOf("Bob").dataset.live).toBe("off");
	});

	test("one live model at a time: the next card takes the slot", async () => {
		const viewer = fakeViewer();
		await render(
			createElement(
				"div",
				null,
				createElement(RecordRow, { record: BOB }),
				createElement(RecordCard, { record: OVERLORD })
			),
			viewer
		);
		await hover("Bob");
		await focus("Overlord");
		expect(viewer.mounted.map((m) => m.url.split("?")[0])).toEqual([
			"https://api.example.test/api/art/model/boss/bob.glb",
			"https://api.example.test/api/art/model/boss/overlord.glb",
		]);
		expect(viewer.disposed.map((url) => url.split("?")[0])).toEqual([
			"https://api.example.test/api/art/model/boss/bob.glb",
		]);
		expect(mediaOf("Bob").dataset.live).toBe("off");
		expect(mediaOf("Overlord").dataset.live).toBe("on");
		expect(dom.container.querySelectorAll("canvas")).toHaveLength(1);
	});

	test("with reduced motion the model does not turn", async () => {
		const viewer = fakeViewer();
		viewer.reduced = true;
		await render(createElement(RecordRow, { record: BOB }), viewer);
		await hover("Bob");
		expect(viewer.mounted[0]?.options.motion).toBe(false);
	});

	test("a device that should not show 3D keeps the still", async () => {
		const viewer = fakeViewer();
		viewer.live = { ...viewer.live, canShow: () => false };
		await render(createElement(RecordRow, { record: BOB }), viewer);
		await hover("Bob");
		expect(viewer.mounted).toHaveLength(0);
		expect(mediaOf("Bob").dataset.live).toBe("off");
	});

	test("unmounting a live card disposes its model", async () => {
		const viewer = fakeViewer();
		await render(createElement(RecordRow, { record: BOB }), viewer);
		await hover("Bob");
		await act(async () => root?.unmount());
		root = undefined;
		expect(viewer.disposed).toHaveLength(1);
		expect(liveSlotTaken()).toBe(false);
	});
});

describe("records without a model", () => {
	test("keep their 2D icon, and hover loads nothing", async () => {
		const viewer = fakeViewer();
		await render(createElement(RecordRow, { record: ICON_ONLY }), viewer);
		const media = mediaOf("Alarm Bell");
		expect(media.dataset.media).toBe("art");
		expect(media.dataset.live).toBeUndefined();
		expect(
			media.querySelector("img.moco-record-art")?.getAttribute("src")
		).toContain("/api/art/icon/boss/alarm-bell/256.webp");
		await hover("Alarm Bell");
		expect(viewer.mounted).toHaveLength(0);
	});

	test("without any art they show the kind's sign, never an empty box", async () => {
		await render(createElement(RecordCard, { record: BARE }), fakeViewer());
		const media = mediaOf("Bare");
		expect(media.dataset.media).toBe("sign");
		expect(media.querySelector(".moco-record-sign")).not.toBeNull();
	});

	test("an empty model (a portal) is no model: the sign shows, hover loads nothing", async () => {
		const viewer = fakeViewer();
		const portal = {
			...BARE,
			modelUrl: "/api/art/model/boss/portal.glb?v=ffffffffffffffffffff",
			name: "Portal",
		} as EntitySummary;
		await render(createElement(RecordCard, { record: portal }), viewer);
		expect(mediaOf("Portal").dataset.media).toBe("sign");
		await hover("Portal");
		expect(viewer.mounted).toHaveLength(0);
	});

	test("a dojo shows the still of the creature it is fought against", async () => {
		const viewer = fakeViewer();
		const dojo = {
			foe: {
				key: BOB.key,
				kind: "boss",
				name: BOB.name,
				slug: BOB.slug,
				still: BOB.still,
			},
			key: "Dojo",
			kind: "dojo",
			name: "Training Hall",
			slug: "training-hall",
			stats: [],
		} as EntitySummary;
		await render(createElement(RecordCard, { record: dojo }), viewer);
		const media = mediaOf("Training Hall");
		expect(media.dataset.media).toBe("still");
		expect(
			media.querySelector("img.moco-record-still")?.getAttribute("src")
		).toContain("/api/art/still/boss/bob/1x.webp");
		await hover("Training Hall");
		expect(viewer.mounted).toHaveLength(0);
	});

	test("the game's one-colour sign takes the kind's ink on the dark plate", async () => {
		const glyph = { name: "boss", tint: true, url: "/api/art/ui/glyph-boss" };
		await render(
			createElement(RecordCard, { glyph, record: BARE }),
			fakeViewer()
		);
		const sign = mediaOf("Bare").querySelector(".moco-record-sign");
		expect(sign?.hasAttribute("data-tint")).toBe(true);
		expect(sign?.getAttribute("class")).toContain("text-moco-orange");
	});
});

describe("questlines, story quests and campaigns", () => {
	const quest = (extra: Partial<EntitySummary>): EntitySummary =>
		({
			key: "c01_m01_AflameUnlit",
			kind: "questline",
			name: "A Flame, Unlit",
			slug: "a-flame-unlit",
			stats: [{ label: "Steps", source: "map script quests", value: 1 }],
			...extra,
		}) as EntitySummary;

	test("show the still of the boss they involve", async () => {
		const record = quest({
			cardArt: {
				ref: { key: "Bob", kind: "boss", name: "Bob", slug: "bob" },
				source: "foe",
				still: BOB.still,
			},
		});
		await render(createElement(RecordCard, { record }), fakeViewer());
		const media = mediaOf("A Flame, Unlit");
		expect(media.dataset.media).toBe("still");
		expect(
			media.querySelector("img.moco-record-still")?.getAttribute("src")
		).toContain("/api/art/still/boss/bob/1x.webp");
	});

	test("show the cover of their place, cropped", async () => {
		const record = quest({
			cardArt: {
				coverUrl: "/api/art/cover/area/tangled-tunnels/640.webp",
				ref: {
					key: "c01_m04",
					kind: "area",
					name: "Tangled Tunnels",
					slug: "tangled-tunnels",
				},
				source: "place",
			},
		});
		await render(createElement(RecordRow, { record }), fakeViewer());
		const media = mediaOf("A Flame, Unlit");
		expect(media.dataset.media).toBe("art");
		const image = media.querySelector("img.moco-record-art");
		expect(image?.getAttribute("src")).toContain(
			"/api/art/cover/area/tangled-tunnels/640.webp"
		);
		expect(image?.getAttribute("class")).toContain("object-cover");
	});

	test("without any linked art they are a text tile: no picture, no sign", async () => {
		await render(
			createElement(RecordCard, { record: quest({}) }),
			fakeViewer()
		);
		const card = button("A Flame, Unlit");
		expect(card.querySelector(".moco-record-media")).toBeNull();
		expect(card.querySelector(".moco-record-sign")).toBeNull();
		expect(card.querySelector('[data-tile="text"]')).not.toBeNull();
		expect(card.textContent).toContain("Questline");
		expect(card.textContent).toContain("1 step");
		expect(card.textContent).not.toContain("1 steps");
	});
});

describe("the list", () => {
	test("rows or grid, select callback, selected record marked", async () => {
		const picked: string[] = [];
		const viewer = fakeViewer();
		const list = (layout: "row" | "grid") =>
			createElement(RecordCollection, {
				label: "Bosses",
				layout,
				onSelect: (record: EntitySummary) => picked.push(record.slug),
				records: [BOB, ICON_ONLY, BARE],
				selectedId: "boss:alarm-bell",
			});
		await render(list("grid"), viewer);
		const ul = dom.container.querySelector("ul.moco-record-list");
		expect(ul?.getAttribute("aria-label")).toBe("Bosses");
		expect(ul?.getAttribute("data-layout")).toBe("grid");
		expect(dom.container.querySelectorAll(".moco-record-card")).toHaveLength(3);
		expect(button("Alarm Bell").getAttribute("aria-current")).toBe("true");
		expect(button("Alarm Bell").dataset.selected).toBe("");
		expect(button("Bob").getAttribute("aria-current")).toBeNull();
		expect(button("Bob").dataset.record).toBe("boss:bob");
		await act(async () => {
			button("Bob").click();
			await wait(1);
		});
		expect(picked).toEqual(["bob"]);
		await act(async () =>
			root?.render(
				createElement(
					LiveSceneContext.Provider,
					{ value: viewer.live },
					list("row")
				)
			)
		);
		expect(dom.container.querySelectorAll(".moco-record-row")).toHaveLength(3);
		expect(dom.container.querySelector("a")).toBeNull();
	});

	test("an empty list shows what the panel passes", async () => {
		await render(
			createElement(RecordCollection, {
				empty: createElement("p", null, "No bosses match"),
				label: "Bosses",
				layout: "row",
				onSelect: () => undefined,
				records: [],
			}),
			fakeViewer()
		);
		expect(dom.container.textContent).toBe("No bosses match");
	});
});
