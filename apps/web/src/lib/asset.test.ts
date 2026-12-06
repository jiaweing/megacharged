/// <reference types="bun" />
import { afterEach, describe, expect, test } from "bun:test";

import {
	apiBase,
	assetUrl,
	coverUrlOf,
	iconUrlOf,
	withoutTrailingSlash,
} from "./asset";

/* The browser of a production build: a page, and no environment values. */

const page = globalThis as { document?: unknown };

const openPage = (api?: string) => {
	page.document = { documentElement: { dataset: api ? { api } : {} } };
};

afterEach(() => {
	page.document = undefined;
});

describe("an address a path can follow", () => {
	test("loses one trailing slash and nothing else", () => {
		expect(withoutTrailingSlash("http://api.example.test:3000/")).toBe(
			"http://api.example.test:3000"
		);
		expect(withoutTrailingSlash("http://api.example.test")).toBe(
			"http://api.example.test"
		);
		expect(withoutTrailingSlash("")).toBe("");
	});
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
