/// <reference types="bun" />
import { afterEach, describe, expect, test } from "bun:test";

import { apiBase, assetUrl, coverUrlOf, iconUrlOf, modelUrlOf } from "./asset";

/* The browser of a production build: a page, and no environment values. */

const page = globalThis as { document?: unknown };

const openPage = (api?: string) => {
	page.document = { documentElement: { dataset: api ? { api } : {} } };
};

afterEach(() => {
	page.document = undefined;
});

describe("the API address in the browser", () => {
	test("comes from the page, without a trailing slash", () => {
		openPage("https://api.example.test/");
		expect(apiBase()).toBe("https://api.example.test");
		expect(assetUrl("/api/art/x/96.webp")).toBe(
			"https://api.example.test/api/art/x/96.webp"
		);
	});

	test("a page without an address does not throw", () => {
		openPage();
		expect(() => assetUrl("/api/art/x/96.webp")).not.toThrow();
		expect(assetUrl("/api/art/x/96.webp")).toEndWith("/api/art/x/96.webp");
	});
});

describe("pictures of a list item", () => {
	test("an item with an icon gets the asked size", () => {
		openPage("https://api.example.test");
		const item = { iconUrl: "/api/art/boss/overlord/256.webp" };
		expect(iconUrlOf(item, 96)).toBe(
			"https://api.example.test/api/art/boss/overlord/96.webp"
		);
		expect(iconUrlOf(item)).toBe(
			"https://api.example.test/api/art/boss/overlord/256.webp"
		);
	});

	test("an item without pictures gets none, and nothing throws", () => {
		openPage();
		for (const item of [
			undefined,
			{},
			{ iconUrl: undefined },
			{ iconUrl: "" },
		]) {
			expect(iconUrlOf(item)).toBeUndefined();
			expect(coverUrlOf(item)).toBeUndefined();
		}
		expect(iconUrlOf({ iconUrl: 7 })).toBeUndefined();
	});
});

describe("the 3D model of a record", () => {
	const still = {
		blur: "data:,",
		color: "#000",
		height: 256,
		urls: { "1x": "/s/1x.webp", "2x": "/s/2x.webp" },
		width: 256,
	};

	test("a detail with an empty model has none", () => {
		const portal = {
			art: { model: { animated: false, bytes: 108, url: "/m/portal.glb" } },
			modelUrl: "/m/portal.glb",
		};
		expect(modelUrlOf(portal)).toBeUndefined();
	});

	test("a detail with a real model keeps it", () => {
		const boss = {
			art: { model: { animated: true, bytes: 480_000, url: "/m/boss.glb" } },
		};
		expect(modelUrlOf(boss)).toBe("/m/boss.glb");
	});

	test("without a size the model stays, with or without a still", () => {
		expect(modelUrlOf({ modelUrl: "/m/boss.glb" })).toBe("/m/boss.glb");
		expect(modelUrlOf({ modelUrl: "/m/boss.glb", still })).toBe("/m/boss.glb");
		expect(modelUrlOf({})).toBeUndefined();
		expect(modelUrlOf(undefined)).toBeUndefined();
	});
});
