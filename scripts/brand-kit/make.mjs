/*
 * Builds the Megacharged brand kit: every logo file the /brand page offers,
 * and the zip that holds them all.
 *
 *   cd scripts/brand-kit && bun install && bun make.mjs
 *
 * It is not part of the site build. Run it when the mark or the wordmark
 * changes and commit what it writes to apps/web/public/brand. The files it
 * lists must match LOGO_VARIANTS in apps/web/src/lib/brand-kit.ts; the test
 * beside that file fails when they do not.
 *
 * The mark is the drawing in packages/ui/src/components/wordmark.tsx. The
 * wordmark is Golos Text 900 (SIL Open Font License) turned into outlines and
 * laid out as the site sets it beside the mark, so the files need no font.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { strToU8, zipSync } from "fflate";
import opentype from "opentype.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const FONT_FILE = join(ROOT, "apps/web/assets/og/golos-text-900.woff");
const OUT_DIR = join(ROOT, "apps/web/public/brand");
const ZIP_NAME = "megacharged-brand-kit.zip";
const PNG_SIZES = [512, 1024, 2048];

// The mark: a 64 unit tile with three smooth claw slashes, each one solid in the
// other ink from the tile.
const MARK = 64;
const TILE_RADIUS = 18;
const CLAWS =
	"M34.92 9.57C25.4 11.04 17.72 20.88 10.91 40.31C24.55 26.21 32.23 16.38 34.92 9.57ZM46.34 13.8C35.6 16.83 25.75 29.44 15.56 53.2C32.58 34.77 42.43 22.16 46.34 13.8ZM53.2 23.86C43.68 25.33 36 35.16 29.19 54.59C42.83 40.5 50.51 30.66 53.2 23.86Z";
const edge = MARK - TILE_RADIUS;
const corner = `A${TILE_RADIUS} ${TILE_RADIUS} 0 0 1`;
const TILE = `M${TILE_RADIUS} 0H${edge}${corner} ${MARK} ${TILE_RADIUS}V${edge}${corner} ${edge} ${MARK}H${TILE_RADIUS}${corner} 0 ${edge}V${TILE_RADIUS}${corner} ${TILE_RADIUS} 0Z`;

// The wordmark beside it, as the site's Wordmark sets it: the type is 5/8 of
// the mark's height, a quarter of the mark away, tracking -0.025em, on one
// line of height 1 centred on the mark.
const FONT_SIZE = 40;
const GAP = 16;
const TRACKING_EM = -0.025;
const WORD = "Megacharged";
const FIRST_HALF = "Mega".length;
/** "charged" in the full logo: the same ink, lighter. */
const SECOND_HALF_OPACITY = 0.6;

const BLACK = "#000000";
const WHITE = "#ffffff";

const round = (value) => Math.round(value * 100) / 100;

/** Outlines of the two halves of the wordmark and the right edge of the last letter. */
function outlineWord() {
	const bytes = readFileSync(FONT_FILE);
	const font = opentype.parse(
		bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
	);
	const scale = FONT_SIZE / font.unitsPerEm;
	const ascent = font.tables.hhea.ascender * scale;
	const descent = -font.tables.hhea.descender * scale;
	const lineTop = (MARK - FONT_SIZE) / 2;
	const baseline = lineTop + (FONT_SIZE - (ascent + descent)) / 2 + ascent;

	const glyphs = font.stringToGlyphs(WORD);
	const halves = ["", ""];
	let x = MARK + GAP;
	let right = x;
	for (const [index, glyph] of glyphs.entries()) {
		const path = glyph.getPath(x, baseline, FONT_SIZE);
		halves[index < FIRST_HALF ? 0 : 1] += path.toPathData(2);
		right = Math.max(right, path.getBoundingBox().x2);
		const next = glyphs[index + 1];
		if (next) {
			x +=
				(glyph.advanceWidth + font.getKerningValue(glyph, next)) * scale +
				TRACKING_EM * FONT_SIZE;
		}
	}
	return { first: halves[0], right, second: halves[1] };
}

const word = outlineWord();
const LOGO_WIDTH = Math.ceil(word.right);

/**
 * One ink: the tile with the claws cut out of it, so the ground shows through
 * them, and the whole word solid. Nothing is tinted, so it prints in one ink.
 */
const oneInk = (ink) => ({
	mark: `<path fill="${ink}" fill-rule="evenodd" d="${TILE}${CLAWS}"/>`,
	word: `<path fill="${ink}" d="${word.first}${word.second}"/>`,
});

/**
 * The logo as the site shows it: a tile in one ink with the claws in the
 * other, and the second half of the word lighter.
 */
const full = (ink, claws) => ({
	mark: `<path fill="${ink}" d="${TILE}"/><path fill="${claws}" fill-rule="evenodd" d="${CLAWS}"/>`,
	word: `<path fill="${ink}" d="${word.first}"/><path fill="${ink}" fill-opacity="${SECOND_HALF_OPACITY}" d="${word.second}"/>`,
});

const INKS = {
	black: oneInk(BLACK),
	"full-dark": full(WHITE, BLACK),
	"full-light": full(BLACK, WHITE),
	white: oneInk(WHITE),
};

const svg = (width, body, title) =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${MARK}" width="${width * 8}" height="${MARK * 8}"><title>${title}</title>${body}</svg>\n`;

const files = {};
for (const [ink, parts] of Object.entries(INKS)) {
	files[`megacharged-mark-${ink}.svg`] = svg(
		MARK,
		parts.mark,
		"Megacharged mark"
	);
	files[`megacharged-logo-${ink}.svg`] = svg(
		LOGO_WIDTH,
		parts.mark + parts.word,
		"Megacharged"
	);
}

rmSync(OUT_DIR, { force: true, recursive: true });
mkdirSync(OUT_DIR, { recursive: true });

const zipped = {};
for (const [name, source] of Object.entries(files)) {
	writeFileSync(join(OUT_DIR, name), source);
	zipped[name] = strToU8(source);
	for (const size of PNG_SIZES) {
		const png = new Resvg(source, { fitTo: { mode: "width", value: size } })
			.render()
			.asPng();
		const pngName = name.replace(".svg", `-${size}.png`);
		writeFileSync(join(OUT_DIR, pngName), png);
		zipped[pngName] = new Uint8Array(png);
	}
}

const README = `Megacharged brand kit
https://mc.jiaweing.com/brand

Megacharged is an unofficial fan site for the game mo.co. It is not
affiliated with, endorsed by or sponsored by Supercell, the game's makers.
Nothing in this kit is Supercell or mo.co art: the mark is our own drawing
and the wordmark is set in Golos Text (SIL Open Font License).

Files
  megacharged-mark-*   the claw mark alone, square
  megacharged-logo-*   the claw mark with the Megacharged wordmark

  black        one ink, solid black, for light backgrounds
  white        one ink, solid white, for dark backgrounds
  full-light   the logo as the site shows it, for light backgrounds
  full-dark    the logo as the site shows it, for dark backgrounds

  Each one as SVG and as PNG with a transparent background, ${PNG_SIZES.join(", ")} px
  wide. In the black and white files the claws are cut out, so the
  background shows through them.

Use
  Keep clear space of half the mark's height on every side.
  Smallest size: the mark 16 px, the logo 100 px wide.
  Black or white only. Do not recolour, stretch, tilt, outline or add
  effects, and do not redraw the mark or retype the wordmark.
  Do not use the logo in a way that suggests Megacharged is official or
  that Supercell endorses your product.

Colours
  Black #000000, White #ffffff. The site's colours are listed on the page
  above.
`;
zipped["README.txt"] = strToU8(README);

// A fixed date, so the same files give the same zip, byte for byte.
const ZIP_DATE = new Date(2026, 11, 9, 12, 0, 0);
const zip = zipSync(
	Object.fromEntries(
		Object.entries(zipped)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([name, bytes]) => [name, [bytes, { mtime: ZIP_DATE }]])
	),
	{ level: 9 }
);
writeFileSync(join(OUT_DIR, ZIP_NAME), zip);

console.log(
	JSON.stringify({
		files: Object.keys(zipped).length,
		logo: { height: MARK, width: LOGO_WIDTH },
		wordRight: round(word.right),
		zipBytes: zip.length,
	})
);
