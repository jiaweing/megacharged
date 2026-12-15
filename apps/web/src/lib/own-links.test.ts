/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { SITE_ORIGIN, SOURCE_URL } from "@mocodb/game-data/site";
import { SPEEDRUN_CATEGORIES, SPEEDRUN_GAME } from "@mocodb/game-data/speedrun";

import { BRAND_FONTS } from "./brand-kit";

/*
 * Links between our own pages open in the same tab and never look like they
 * leave the site (Jia Wei, 15 Dec 2026, issue #26). Only a real third-party
 * link may open a new tab or carry the off-site arrow.
 */

const ROOT = join(import.meta.dir, "..", "..", "..", "..");
const SOURCES = [
	join(ROOT, "apps", "web", "src"),
	join(ROOT, "packages", "ui", "src"),
];

/** Hosts that are ours: the site, its old addresses and the creator's site. */
const OWN_HOST = /(^|\.)(jiaweing\.com|titan\.tf)$/;

/** Icons that tell a visitor a link leaves the site. */
const OFF_SITE_ICON =
	/<(ArrowUpRightIcon|ExternalLinkIcon|SquareArrowOutUpRightIcon|ArrowUpRightFromSquareIcon|ArrowUpRightSquareIcon)\b/;

/** Href expressions that make one of our own addresses. */
const OWN_HREF =
	/^(\{\s*)?(["'`]\/|SITE_ORIGIN|BRAND_PATH|entityHref|kindHref|patchHref)/;

const HREF_ATTR = /\bhref=(\{[^}]*\}|"[^"]*")/;
const NEW_TAB_ATTR = /\btarget=["{]?"?_blank/;
const LITERAL_URL = /^"https?:/;

function sourceFiles(dir: string): string[] {
	return readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter(
			(entry) =>
				entry.isFile() &&
				entry.name.endsWith(".tsx") &&
				!entry.name.includes(".test.")
		)
		.map((entry) => join(entry.parentPath, entry.name));
}

const FILES = SOURCES.flatMap(sourceFiles).map((path) => ({
	name: relative(ROOT, path).replaceAll("\\", "/"),
	text: readFileSync(path, "utf8"),
}));

/** Each `<a ...>` opening tag with its href expression and target. */
function anchors(text: string) {
	return [...text.matchAll(/<a\s([^>]*?)>/gs)].map((match) => {
		const attrs = match[1] ?? "";
		return {
			href: HREF_ATTR.exec(attrs)?.[1] ?? "",
			newTab: NEW_TAB_ATTR.test(attrs),
		};
	});
}

describe("links to our own pages", () => {
	test("the scan finds the app's components", () => {
		expect(FILES.length).toBeGreaterThan(50);
	});

	test("no next/link to our pages carries an off-site icon", () => {
		const offenders = FILES.flatMap(({ name, text }) =>
			[...text.matchAll(/<Link\b[\s\S]*?<\/Link>/g)]
				.filter((match) => OFF_SITE_ICON.test(match[0]))
				.map(() => name)
		);
		expect(offenders).toEqual([]);
	});

	test("no link to our pages opens a new tab", () => {
		const offenders = FILES.flatMap(({ name, text }) =>
			anchors(text)
				.filter(({ href, newTab }) => newTab && OWN_HREF.test(href))
				.map(({ href }) => `${name}: ${href}`)
		);
		const literal = FILES.flatMap(({ name, text }) =>
			anchors(text)
				.filter(({ href, newTab }) => newTab && LITERAL_URL.test(href))
				.filter(({ href }) => OWN_HOST.test(new URL(href.slice(1, -1)).host))
				.map(({ href }) => `${name}: ${href}`)
		);
		expect([...offenders, ...literal]).toEqual([]);
	});

	test("every address a new-tab link uses is a third party's", () => {
		const own = new URL(SITE_ORIGIN).host;
		const addresses = [
			SOURCE_URL,
			SPEEDRUN_GAME.url,
			...BRAND_FONTS.map((font) => font.href),
			...Object.values(SPEEDRUN_CATEGORIES).map((category) => category?.url),
		].filter((url): url is string => typeof url === "string");
		expect(addresses.length).toBeGreaterThan(3);
		for (const address of addresses) {
			const { host } = new URL(address);
			expect(host).not.toBe(own);
			expect(OWN_HOST.test(host)).toBe(false);
		}
	});
});
