import { expect, test } from "bun:test";

import type { VersionInfo } from "../src/api";
import {
	entityHref,
	hasPatchHistory,
	kindHref,
	patchHasChanges,
	patchHref,
	sitemapPages,
} from "../src/site";

/* Made-up versions and records; the gate over real API answers is tested in apps/server. */

const version = (gameVersion: string, importedAt: string): VersionInfo => ({
	contentVersion: `${gameVersion}.1`,
	counts: {},
	gameVersion,
	importedAt,
});

const VERSIONS = [
	{
		...version("2.0.0", "2026-03-01T10:00:00.000Z"),
		changes: { added: 2, changed: 1, removed: 0 },
		previousVersion: "1.0.0",
	},
	version("1.0.0", "2026-01-01T10:00:00.000Z"),
];

const pagesOf = (entries: Parameters<typeof sitemapPages>[0]["entries"]) =>
	sitemapPages({ entries, latest: "2.0.0", versions: VERSIONS });

test("builds the page addresses the site links to", () => {
	expect(kindHref("upgradeCore")).toBe("/db/upgrade-cores");
	expect(entityHref("boss", "big-one")).toBe("/db/bosses/big-one");
	expect(patchHref("14.4.0")).toBe("/patches/14.4.0");
	expect(patchHref("1.0 beta")).toBe("/patches/1.0%20beta");
});

test("lists home, database, brand kit, kind lists with records, records and patches, no old /map address", () => {
	const pages = pagesOf([
		{ kind: "world", slug: "first-world" },
		{ kind: "boss", slug: "big-one" },
		{ kind: "boss", slug: "big-one" },
	]);
	expect(pages.map((page) => page.path)).toEqual([
		"/",
		"/db",
		"/brand",
		"/db/worlds",
		"/db/bosses",
		"/db/worlds/first-world",
		"/db/bosses/big-one",
		"/patches",
		"/patches/2.0.0",
	]);
});

test("dates latest pages with the latest import and each patch with its own", () => {
	const dates = Object.fromEntries(
		pagesOf([{ kind: "boss", slug: "big-one" }]).map((page) => [
			page.path,
			page.lastModified,
		])
	);
	expect(dates["/"]).toBe("2026-03-01T10:00:00.000Z");
	// The brand kit shows no game data, so no import dates it.
	expect(dates["/brand"]).toBeUndefined();
	expect(dates["/db/bosses/big-one"]).toBe("2026-03-01T10:00:00.000Z");
	expect(dates["/patches/2.0.0"]).toBe("2026-03-01T10:00:00.000Z");
});

test("names no record the API did not list and no docs page", () => {
	const paths = pagesOf([]).map((page) => page.path);
	expect(paths).toEqual(["/", "/db", "/brand", "/patches", "/patches/2.0.0"]);
	expect(paths.some((path) => path.includes("docs"))).toBe(false);
});

test("leaves out a kind this build has no pages for", () => {
	const entries = [
		{ kind: "boss", slug: "big-one" },
		{ kind: "newKind", slug: "unknown" },
	] as Parameters<typeof sitemapPages>[0]["entries"];
	const paths = pagesOf(entries).map((page) => page.path);
	expect(paths).toContain("/db/bosses/big-one");
	expect(paths.some((path) => path.includes("unknown"))).toBe(false);
});

test("leaves the date out before the first import", () => {
	expect(sitemapPages({ entries: [], versions: [] })).toEqual([
		{ path: "/" },
		{ path: "/db" },
		{ path: "/brand" },
	]);
});

test("patch history starts with the second imported version", () => {
	expect(hasPatchHistory(undefined)).toBe(false);
	expect(hasPatchHistory([])).toBe(false);
	expect(hasPatchHistory(VERSIONS.slice(0, 1))).toBe(false);
	expect(hasPatchHistory(VERSIONS)).toBe(true);
});

test("names no patch page while there is one version, nothing to compare", () => {
	const paths = sitemapPages({
		entries: [{ kind: "boss", slug: "big-one" }],
		latest: "2.0.0",
		versions: VERSIONS.slice(0, 1),
	}).map((page) => page.path);
	expect(paths).toEqual([
		"/",
		"/db",
		"/brand",
		"/db/bosses",
		"/db/bosses/big-one",
	]);
});

test("a patch page with nothing to list stays out of the sitemap", () => {
	expect(patchHasChanges(undefined)).toBe(false);
	// The oldest version has nothing to be compared with.
	expect(patchHasChanges(VERSIONS[1])).toBe(false);
	expect(patchHasChanges(VERSIONS[0])).toBe(true);
	const quiet = {
		...version("3.0.0", "2026-05-01T10:00:00.000Z"),
		changes: { added: 0, changed: 0, removed: 0 },
		previousVersion: "2.0.0",
	};
	expect(patchHasChanges(quiet)).toBe(false);
	const paths = sitemapPages({
		entries: [],
		latest: "3.0.0",
		versions: [quiet, ...VERSIONS],
	}).map((page) => page.path);
	expect(paths.filter((path) => path.startsWith("/patches"))).toEqual([
		"/patches",
		"/patches/2.0.0",
	]);
});

test("a record page names its picture for the image sitemap", () => {
	const pages = pagesOf([
		{
			image: "/api/art/boss/big-one/still/512.webp",
			kind: "boss",
			slug: "big-one",
		},
		{ kind: "boss", slug: "no-picture" },
	]);
	const byPath = Object.fromEntries(pages.map((page) => [page.path, page]));
	expect(byPath["/db/bosses/big-one"]?.image).toBe(
		"/api/art/boss/big-one/still/512.webp"
	);
	expect(byPath["/db/bosses/no-picture"]).not.toHaveProperty("image");
	expect(byPath["/db/bosses"]).not.toHaveProperty("image");
});
