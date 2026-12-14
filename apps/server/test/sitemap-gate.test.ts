import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { SitemapEntry, VersionInfo } from "@mocodb/game-data/api";
import {
	BRAND_PATH,
	type SitePage,
	sitemapPages,
} from "@mocodb/game-data/site";
import { Hono } from "hono";

import { createGameRoutes } from "../src/routes/game";
import {
	HIDDEN_WORD,
	NEW_VERSION,
	OLD_VERSION,
	seedGameFixtures,
} from "./game-fixtures";

/*
 * The web app's sitemap.xml, built the way the web app builds it: the page
 * list from the shared builder, fed by the API's own answers over a database
 * that holds released and unreleased records side by side. No unreleased
 * record, and no list of a kind with nothing released, may be named.
 */

const app = new Hono().route("/api", createGameRoutes());
let database: TestDatabase | undefined;

const getJson = async <T>(path: string): Promise<T> => {
	const response = await app.request(`/api${path}`);
	expect(response.status).toBe(200);
	return (await response.json()) as T;
};

let pages: SitePage[] = [];

beforeAll(async () => {
	database = await connectTestDatabase("sitemap");
	await seedGameFixtures();
	const [versions, sitemap] = await Promise.all([
		getJson<{ latest?: string; versions: VersionInfo[] }>("/versions"),
		getJson<{ entries: SitemapEntry[] }>("/sitemap"),
	]);
	pages = sitemapPages({
		entries: sitemap.entries,
		latest: versions.latest,
		versions: versions.versions,
	});
});

afterAll(async () => {
	await database?.close();
});

describe("sitemap.xml over the API", () => {
	test("names no unreleased record", () => {
		const paths = pages.map((page) => page.path);
		expect(paths.filter((path) => path.includes(HIDDEN_WORD))).toEqual([]);
		// Released in the old version only, hidden in the latest one.
		expect(paths).not.toContain("/db/upgrade-cores/faded-ring");
		// Released in the old version only, gone from the latest one.
		expect(paths).not.toContain("/db/passives/old-charm");
	});

	test("lists every released record of the latest version and its kind list", () => {
		expect(pages.map((page) => page.path).sort()).toEqual(
			[
				"/",
				BRAND_PATH,
				"/db",
				"/db/areas",
				"/db/areas/open-meadow",
				"/db/gadgets",
				"/db/gadgets/late-gadget",
				"/db/monsters",
				"/db/monsters/meadow-grub",
				"/db/weapons",
				"/db/weapons/plain-blade",
				"/patches",
				`/patches/${NEW_VERSION}`,
			].sort()
		);
		// The oldest version has nothing to be compared with: its page lists
		// no change, so the sitemap leaves it out.
		expect(pages.map((page) => page.path)).not.toContain(
			`/patches/${OLD_VERSION}`
		);
	});

	test("dates every page with the import time of the data it shows", () => {
		// The brand kit is not game data, so it carries no import time.
		for (const page of pages.filter((item) => item.path !== BRAND_PATH)) {
			expect(page.lastModified).toBe("2026-01-01T00:00:00.000Z");
		}
	});
});
