/// <reference types="bun" />
import { afterEach, describe, expect, test } from "bun:test";
import type { EntityDetail, SearchResult } from "@mocodb/game-data/api";
import type { ResolvedRef } from "@mocodb/game-data/entity";
import type { ReactNode } from "react";

import { BOB, ICON_ONLY } from "@/components/records/records-fixtures";
import type { Stage, StageGroup } from "@/lib/map/model";
import { fire, installDom, type TestDom, wait } from "@/test/dom";

/*
 * The 3D still outside the record cards: the hero of a record shows the
 * live model for any kind with a model and the still as its poster, search
 * results and an area's residents show the still of a record with a model,
 * and records without one keep their 2D art. linkedom has no WebGL, so the
 * hero stays on its poster, as on a device without a graphics chip.
 */

const dom: TestDom = installDom();
const { act, createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { RecordHero } = await import("./record-panel");
const { Residents } = await import("./record-place");
const { ScreenSearch } = await import("./screen-search");
const { RecordStill } = await import("@/components/records/record-still");

let root: ReturnType<typeof createRoot> | undefined;

async function render(ui: ReactNode): Promise<void> {
	root = createRoot(dom.container);
	await act(() => {
		root?.render(ui);
	});
}

afterEach(async () => {
	await act(() => {
		root?.unmount();
	});
	root = undefined;
});

const STILL = BOB.still as NonNullable<typeof BOB.still>;

const entity = (fields: Partial<EntityDetail>): EntityDetail =>
	({
		data: {},
		firstSeenVersion: "14.4.0",
		gameVersion: "14.4.0",
		key: "Bob",
		kind: "boss",
		lastSeenVersion: "14.4.0",
		linked: {},
		name: "Bob",
		refs: [],
		slug: "bob",
		stats: [],
		...fields,
	}) as EntityDetail;

/** React writes srcSet and fetchPriority; linkedom keeps the case a browser would drop. */
const attributeOf = (
	element: Element | undefined,
	name: string
): string | undefined =>
	[...(element?.attributes ?? [])].find(
		(attribute) => attribute.name.toLowerCase() === name
	)?.value;

const images = (): HTMLImageElement[] => [
	...dom.container.querySelectorAll("img"),
];

describe("record hero", () => {
	test("a record of any kind with a model gets the live viewer over its still", async () => {
		// Gear has no model today; the hero must follow the data, not the kind.
		await render(
			createElement(RecordHero, {
				entity: entity({
					iconUrl: "/api/art/icon/weapon/blade/256.webp?v=1",
					key: "Blade",
					kind: "weapon",
					modelUrl: "/api/art/model/weapon/blade.glb?v=2",
					name: "Blade",
					slug: "blade",
					still: STILL,
				}),
			})
		);
		const figure = dom.container.querySelector("figure");
		expect(figure?.getAttribute("aria-label")).toContain("3D model of Blade");
		const [poster, ...others] = images();
		expect(others).toHaveLength(0);
		expect(poster?.getAttribute("src")).toContain(
			"/api/art/still/boss/bob/1x.webp"
		);
		const srcSet = attributeOf(poster, "srcset");
		expect(srcSet).toContain("2x.webp");
		expect(srcSet).toContain("512w");
		expect(poster?.getAttribute("alt")).toBe("Blade");
		expect(poster?.getAttribute("loading")).toBe("eager");
		expect(attributeOf(poster, "fetchpriority")).toBe("high");
		const media = poster?.closest(".moco-record-media") as HTMLElement;
		expect(media.dataset.media).toBe("still");
		expect(media.getAttribute("style")).toContain(STILL.blur);
		// No graphics chip: the still stays and nothing says it is loading.
		expect(dom.container.textContent).not.toContain("Loading 3D");
	});

	test("a model without a still keeps the 2D icon as its poster", async () => {
		await render(
			createElement(RecordHero, {
				entity: entity({ ...BOB, still: undefined }),
			})
		);
		expect(dom.container.querySelector("figure")).not.toBeNull();
		expect(images().map((image) => image.getAttribute("src"))).toEqual([
			expect.stringContaining("/api/art/icon/boss/bob/256.webp"),
		]);
	});

	test("a record without a model keeps its 2D art and no viewer", async () => {
		await render(
			createElement(RecordHero, {
				entity: entity({ ...ICON_ONLY }),
			})
		);
		expect(dom.container.querySelector("figure")).toBeNull();
		expect(dom.container.querySelector(".moco-record-still")).toBeNull();
		expect(images()[0]?.getAttribute("src")).toContain(
			"/api/art/icon/boss/alarm-bell/"
		);
	});
});

describe("record still", () => {
	test("keeps its square and blur until loaded, then marks it loaded", async () => {
		await render(
			createElement(RecordStill, {
				className: "size-8",
				sizes: "32px",
				still: STILL,
			})
		);
		const media = dom.container.querySelector(
			".moco-record-media"
		) as HTMLElement;
		expect(media.className).toContain("aspect-square");
		expect(media.hasAttribute("data-loaded")).toBe(false);
		const image = images()[0] as HTMLImageElement;
		expect(image.getAttribute("loading")).toBe("lazy");
		expect(image.getAttribute("width")).toBe("256");
		expect(image.getAttribute("height")).toBe("256");
		await act(async () => {
			fire(image, "load");
			await wait(1);
		});
		expect(
			dom.container
				.querySelector(".moco-record-media")
				?.hasAttribute("data-loaded")
		).toBe(true);
	});

	test("shows the 2D art in its place when the still fails", async () => {
		await render(
			createElement(RecordStill, {
				fallback: createElement("img", { alt: "", src: "/icon.webp" }),
				sizes: "32px",
				still: STILL,
			})
		);
		await act(async () => {
			fire(images()[0] as HTMLImageElement, "error");
			await wait(1);
		});
		expect(dom.container.querySelector(".moco-record-still")).toBeNull();
		expect(images()[0]?.getAttribute("src")).toBe("/icon.webp");
	});
});

describe("residents of an area", () => {
	const group = (fields: Partial<StageGroup>): StageGroup =>
		({ cat: "boss", count: 3, type: "boss", ...fields }) as StageGroup;
	const linkOf = (record: typeof BOB): ResolvedRef => ({
		key: record.key,
		kind: record.kind,
		name: record.name,
		slug: record.slug,
		still: record.still,
	});

	test("a resident with a model shows its still, the others their icon", async () => {
		const stage = {
			entry: { kind: "area", slug: "open-meadow" },
			groups: [
				group({
					entry: { kind: "boss", slug: "bob" },
					iconUrl: "/icon/bob/96.webp",
					id: "boss:Bob",
					name: "Bob",
				}),
				group({
					entry: { kind: "boss", slug: "alarm-bell" },
					iconUrl: "/icon/alarm-bell/96.webp",
					id: "boss:AlarmBell",
					name: "Alarm Bell",
				}),
			],
		} as unknown as Stage;
		await render(
			createElement(Residents, {
				actions: {
					onGo: () => undefined,
					onJobs: () => undefined,
					onOpen: () => undefined,
					onPickGroup: () => undefined,
				},
				entity: entity({
					key: "OpenMeadow",
					kind: "area",
					linked: {
						"boss:AlarmBell": linkOf(ICON_ONLY),
						"boss:Bob": linkOf(BOB),
					},
					name: "Open Meadow",
					slug: "open-meadow",
				}),
				stage,
			})
		);
		const rows = [...dom.container.querySelectorAll("button")];
		const bob = rows.find((row) => row.textContent?.includes("Bob"));
		const bell = rows.find((row) => row.textContent?.includes("Alarm Bell"));
		expect(
			bob?.querySelector(".moco-record-still")?.getAttribute("src")
		).toContain("/api/art/still/boss/bob/1x.webp");
		expect(bob?.querySelector('img[src="/icon/bob/96.webp"]')).toBeNull();
		expect(bell?.querySelector(".moco-record-still")).toBeNull();
		expect(bell?.querySelector("img")?.getAttribute("src")).toBe(
			"/icon/alarm-bell/96.webp"
		);
	});
});

describe("search results", () => {
	test("a found record with a model shows its still, one without its icon", async () => {
		const results: SearchResult[] = [
			{ ...BOB, kindLabel: "Boss" },
			{ ...ICON_ONLY, kindLabel: "Boss" },
		];
		const realFetch = globalThis.fetch;
		globalThis.fetch = (async () =>
			Response.json({ query: "b", results })) as unknown as typeof fetch;
		try {
			await render(
				createElement(ScreenSearch, {
					initialQuery: "bo",
					onOpenRecord: () => undefined,
					onPickGroup: () => undefined,
					stage: { groups: [] } as unknown as Stage,
				})
			);
			await act(async () => {
				await wait(400);
			});
		} finally {
			globalThis.fetch = realFetch;
		}
		const rows = [...dom.container.querySelectorAll("li button")];
		const bob = rows.find((row) => row.textContent?.includes("Bob"));
		const bell = rows.find((row) => row.textContent?.includes("Alarm Bell"));
		expect(
			bob?.querySelector(".moco-record-still")?.getAttribute("src")
		).toContain("/api/art/still/boss/bob/1x.webp");
		expect(
			bob?.querySelector(".moco-record-still")?.getAttribute("sizes")
		).toBe("32px");
		expect(bell?.querySelector(".moco-record-still")).toBeNull();
		expect(bell?.querySelector("img")?.getAttribute("src")).toContain(
			"/api/art/icon/boss/alarm-bell/96.webp"
		);
	});
});
