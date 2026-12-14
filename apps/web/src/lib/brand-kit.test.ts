import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
	BRAND_ZIP,
	filesOf,
	LOGO_COLOURS,
	LOGO_VARIANTS,
	PNG_SIZES,
	pngFile,
	SITE_COLOURS,
	svgFile,
} from "./brand-kit";

/*
 * The brand kit page promises a working download behind every button. These
 * tests hold it to that: every file the page names is in public/brand with
 * the size and the inks it claims, the zip holds them all, and the colours
 * shown are the theme's own values.
 */

const PUBLIC_DIR = join(import.meta.dir, "..", "..", "public");
const TOKENS_CSS = join(
	import.meta.dir,
	"..",
	"..",
	"..",
	"..",
	"packages",
	"ui",
	"src",
	"styles",
	"tokens.css"
);

const read = (href: string) => readFileSync(join(PUBLIC_DIR, href));

// A PNG starts with an 8 byte signature and its IHDR chunk: the width and the
// height at bytes 16 and 20, the colour type at byte 25.
const PNG_WIDTH_AT = 16;
const PNG_HEIGHT_AT = 20;
const PNG_COLOUR_TYPE_AT = 25;
const PNG_RGBA = 6;

const FILL = /fill="(#[0-9a-f]{6})"/g;
const fillsOf = (svg: string): string[] =>
	[...new Set([...svg.matchAll(FILL)].map((match) => match[1] ?? ""))].sort();

describe("the logo files of the brand kit", () => {
	test("every logo comes as the mark alone and with the wordmark, in black, white and full", () => {
		expect(LOGO_VARIANTS.map((variant) => variant.id)).toEqual([
			"mark-black",
			"mark-white",
			"mark-full-light",
			"mark-full-dark",
			"logo-black",
			"logo-white",
			"logo-full-light",
			"logo-full-dark",
		]);
	});

	test("the folder holds exactly the files the page offers", () => {
		const offered = [
			...LOGO_VARIANTS.flatMap((variant) =>
				filesOf(variant).map((file) => file.name)
			),
			BRAND_ZIP.name,
		].sort();
		expect(readdirSync(join(PUBLIC_DIR, "brand")).sort()).toEqual(offered);
	});

	test("every SVG is drawn on the box the page lays it out in", () => {
		for (const variant of LOGO_VARIANTS) {
			const svg = read(svgFile(variant).href).toString("utf8");
			expect(svg).toContain(`viewBox="0 0 ${variant.width} ${variant.height}"`);
			expect(svg).toContain("<title>Megacharged");
			// Outlines only: no text that needs a font, nothing loaded from outside.
			expect(svg).not.toContain("<text");
			expect(svg).not.toContain("href=");
		}
	});

	test("the black and the white files use that one ink, and no file is tinted", () => {
		for (const variant of LOGO_VARIANTS) {
			const svg = read(svgFile(variant).href).toString("utf8");
			// Solid inks only: no part of the mark or the word is dimmed.
			expect(svg).not.toContain("opacity");
			if (variant.ink === "black") {
				expect(fillsOf(svg)).toEqual(["#000000"]);
			} else if (variant.ink === "white") {
				expect(fillsOf(svg)).toEqual(["#ffffff"]);
			} else {
				expect(fillsOf(svg)).toEqual(["#000000", "#ffffff"]);
			}
		}
	});

	test("every PNG has the width it is named for, the logo's shape and a transparent ground", () => {
		for (const variant of LOGO_VARIANTS) {
			for (const size of PNG_SIZES) {
				const png = read(pngFile(variant, size).href);
				expect(png.readUInt32BE(PNG_WIDTH_AT)).toBe(size);
				expect(png.readUInt32BE(PNG_HEIGHT_AT)).toBe(
					Math.round((size * variant.height) / variant.width)
				);
				expect(png[PNG_COLOUR_TYPE_AT]).toBe(PNG_RGBA);
			}
		}
	});

	test("the zip holds every file and the notes", () => {
		const zip = read(BRAND_ZIP.href);
		const names = [
			...LOGO_VARIANTS.flatMap((variant) =>
				filesOf(variant).map((file) => file.name)
			),
			"README.txt",
		];
		// A zip names each file it holds in plain bytes.
		for (const name of names) {
			expect(zip.includes(name)).toBe(true);
		}
	});
});

describe("the colours of the brand kit", () => {
	test("the logo is black and white", () => {
		expect(LOGO_COLOURS.map((colour) => colour.hex)).toEqual([
			"#000000",
			"#ffffff",
		]);
	});

	test("every site colour is the theme's own value", () => {
		const tokens = readFileSync(TOKENS_CSS, "utf8");
		for (const colour of SITE_COLOURS) {
			expect(colour.token).toBeDefined();
			// The first time the theme sets it: the :root (light) value.
			const set = tokens.match(
				new RegExp(`${colour.token}:\\s*(#[0-9a-f]{6});`)
			);
			expect(set?.[1]).toBe(colour.hex);
		}
	});

	test("no colour is listed twice", () => {
		const all = [...LOGO_COLOURS, ...SITE_COLOURS].map((colour) => colour.hex);
		expect(new Set(all).size).toBe(all.length);
	});
});
