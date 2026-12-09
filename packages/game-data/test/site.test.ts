import { expect, test } from "bun:test";

import type { VersionInfo } from "../src/api";
import {
	entityHref,
	hasPatchHistory,
	kindHref,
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
	version("2.0.0", "2026-03-01T10:00:00.000Z"),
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

test("lists home, database, leaderboards, brand kit, kind lists with records, records and patches, no old /map address", () => {
	const pages = pagesOf([
		{ kind: "world", slug: "first-world" },
		{ kind: "boss", slug: "big-one" },
		{ kind: "boss", slug: "big-one" },
	]);
	expect(pages.map((page) => page.path)).toEqual([
		"/",
		"/db",
		"/leaderboards",
		"/brand",
		"/db/worlds",
		"/db/bosses",
		"/db/worlds/first-world",
		"/db/bosses/big-one",
		"/patches",
		"/patches/2.0.0",
		"/patches/1.0.0",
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
	expect(dates["/patches/1.0.0"]).toBe("2026-01-01T10:00:00.000Z");
});

test("names no record the API did not list and no docs page", () => {
	const paths = pagesOf([]).map((page) => page.path);
	expect(paths).toEqual([
		"/",
		"/db",
		"/leaderboards",
		"/brand",
		"/patches",
		"/patches/2.0.0",
		"/patches/1.0.0",
	]);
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
		{ path: "/leaderboards" },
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
		"/leaderboards",
		"/brand",
		"/db/bosses",
		"/db/bosses/big-one",
	]);
});
