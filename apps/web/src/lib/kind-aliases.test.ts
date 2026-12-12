import { describe, expect, test } from "bun:test";
import { KIND_INFO } from "@mocodb/game-data/kinds";

import {
	KIND_ALIASES,
	kindAliasRedirects,
	movedPageRedirects,
} from "./kind-aliases";

const PATHS = new Set(Object.values(KIND_INFO).map((info) => info.path));
const slug = (text: string) => text.toLowerCase().replaceAll(" ", "-");

describe("KIND_ALIASES", () => {
	test("every other name lands on a real list", () => {
		for (const path of Object.values(KIND_ALIASES)) {
			expect(PATHS.has(path)).toBe(true);
		}
	});

	test("no other name hides a real list", () => {
		for (const alias of Object.keys(KIND_ALIASES)) {
			expect(PATHS.has(alias)).toBe(false);
		}
	});

	test("covers each kind's name and title when they differ from its path", () => {
		for (const info of Object.values(KIND_INFO)) {
			for (const name of [slug(info.label), slug(info.plural)]) {
				if (name !== info.path) {
					expect(KIND_ALIASES[name]).toBe(info.path);
				}
			}
		}
	});
});

describe("kindAliasRedirects", () => {
	test("sends a list and its records to the real path for good", () => {
		const rules = kindAliasRedirects();
		expect(rules).toContainEqual({
			destination: "/db/quests",
			permanent: true,
			source: "/db/questlines",
		});
		expect(rules).toContainEqual({
			destination: "/db/bosses/:slug",
			permanent: true,
			source: "/db/boss/:slug",
		});
		expect(rules).toHaveLength(Object.keys(KIND_ALIASES).length * 2);
	});
});

describe("movedPageRedirects", () => {
	test("sends /map to the home page with a temporary redirect", () => {
		expect(movedPageRedirects()).toContainEqual({
			destination: "/",
			permanent: false,
			source: "/map",
		});
	});

	test("sends the old ne.co event page to its friendly page for good", () => {
		expect(movedPageRedirects()).toContainEqual({
			destination: "/db/friendlies/neco",
			permanent: true,
			source: "/db/events/neco",
		});
	});
});
