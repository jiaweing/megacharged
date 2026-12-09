/**
 * What the brand kit page (/brand) offers: the logo files in public/brand,
 * the site's colours and its fonts. The files are written by
 * scripts/brand-kit/make.mjs; the test beside this file checks that every
 * file named here is there, and that the colours are the theme's own.
 */

/** Where the logo files are served from. */
const BRAND_DIR = "/brand";

/** Every logo file in one download. */
export const BRAND_ZIP = {
	href: `${BRAND_DIR}/megacharged-brand-kit.zip`,
	name: "megacharged-brand-kit.zip",
} as const;

/** Widths of the PNG files, in pixels. */
export const PNG_SIZES = [512, 1024, 2048] as const;

/** The mark is drawn on a square of 64 units; the logo is as high and wider. */
const MARK_SIZE = 64;
const LOGO_WIDTH = 339;

export type LogoShape = "mark" | "logo";
export type LogoInk = "black" | "white" | "full-light" | "full-dark";

export interface LogoVariant {
	/** The ground the tile shows it on, and the one it is made for. */
	ground: "light" | "dark";
	/** Height of the drawing, in its own units. */
	height: number;
	/** Part of every file name: megacharged-<id>.svg. */
	id: `${LogoShape}-${LogoInk}`;
	ink: LogoInk;
	name: string;
	note: string;
	shape: LogoShape;
	/** Width of the drawing, in its own units. */
	width: number;
}

const INKS = [
	{
		ground: "light",
		ink: "black",
		label: "Black",
		note: "One ink, solid black, for light backgrounds. The claws are cut out, so the background shows through them.",
	},
	{
		ground: "dark",
		ink: "white",
		label: "White",
		note: "One ink, solid white, for dark backgrounds. The claws are cut out, so the background shows through them.",
	},
	{
		ground: "light",
		ink: "full-light",
		label: "Full, on light",
		note: "The logo as the site shows it on a light background: white claws on a black tile.",
	},
	{
		ground: "dark",
		ink: "full-dark",
		label: "Full, on dark",
		note: "The logo as the site shows it on a dark background: black claws on a white tile.",
	},
] as const satisfies readonly {
	ground: LogoVariant["ground"];
	ink: LogoInk;
	label: string;
	note: string;
}[];

const SHAPES = [
	{ label: "Mark", shape: "mark", width: MARK_SIZE },
	{ label: "Logo", shape: "logo", width: LOGO_WIDTH },
] as const satisfies readonly {
	label: string;
	shape: LogoShape;
	width: number;
}[];

/** Every logo: the mark alone and the mark with the wordmark, in each ink. */
export const LOGO_VARIANTS: readonly LogoVariant[] = SHAPES.flatMap(
	({ label: shapeLabel, shape, width }) =>
		INKS.map(({ ground, ink, label, note }) => ({
			ground,
			height: MARK_SIZE,
			id: `${shape}-${ink}` as const,
			ink,
			name: `${shapeLabel}, ${label.toLowerCase()}`,
			note,
			shape,
			width,
		}))
);

export const logoVariant = (id: LogoVariant["id"]): LogoVariant => {
	const found = LOGO_VARIANTS.find((variant) => variant.id === id);
	if (!found) {
		throw new Error(`The brand kit has no logo "${id}".`);
	}
	return found;
};

export interface BrandFile {
	/** Address of the file on the site. */
	href: string;
	/** Short name of the kind of file, for a button: "SVG", "PNG 1024". */
	label: string;
	/** The name the file is saved under. */
	name: string;
}

const brandFile = (name: string, label: string): BrandFile => ({
	href: `${BRAND_DIR}/${name}`,
	label,
	name,
});

export const svgFile = (variant: LogoVariant): BrandFile =>
	brandFile(`megacharged-${variant.id}.svg`, "SVG");

export const pngFile = (
	variant: LogoVariant,
	size: (typeof PNG_SIZES)[number]
): BrandFile =>
	brandFile(`megacharged-${variant.id}-${size}.png`, `PNG ${size}`);

/** The files of one logo, the SVG first. */
export const filesOf = (variant: LogoVariant): BrandFile[] => [
	svgFile(variant),
	...PNG_SIZES.map((size) => pngFile(variant, size)),
];

export interface BrandColour {
	hex: `#${string}`;
	name: string;
	/** The theme variable of packages/ui/src/styles/tokens.css with this value, if any. */
	token?: `--${string}`;
	use: string;
}

/** The two inks of the logo. */
export const LOGO_COLOURS: readonly BrandColour[] = [
	{ hex: "#000000", name: "Black", use: "The logo on light backgrounds" },
	{ hex: "#ffffff", name: "White", use: "The logo on dark backgrounds" },
];

/** The colours of the site around the logo. */
export const SITE_COLOURS: readonly BrandColour[] = [
	{
		hex: "#0d0e10",
		name: "Night",
		token: "--moco-night",
		use: "Top bar and dark panels",
	},
	{
		hex: "#f4f4f2",
		name: "Paper",
		token: "--background",
		use: "Page background in light mode",
	},
	{
		hex: "#ff5331",
		name: "Orange",
		token: "--moco-orange",
		use: "The main button",
	},
	{
		hex: "#00bcfe",
		name: "Cyan",
		token: "--moco-cyan",
		use: "Links and what is picked",
	},
	{
		hex: "#04f7d3",
		name: "Aqua",
		token: "--moco-chaos",
		use: "Tags and highlights",
	},
	{
		hex: "#ffe100",
		name: "Yellow",
		token: "--moco-yellow",
		use: "Counts and accents",
	},
	{
		hex: "#b5f97e",
		name: "Lime",
		token: "--moco-lime",
		use: "Accents",
	},
	{
		hex: "#238ceb",
		name: "Blue",
		token: "--moco-blue",
		use: "Chips and notes",
	},
];

export interface BrandFont {
	/** Where the font comes from. */
	credit: string;
	/** The CSS font-family class that sets a sample in it. */
	fontClass: string;
	href: string;
	/** Whether the font may be used for Megacharged work outside the site. */
	licence: string;
	name: string;
	sample: string;
	use: string;
}

export const BRAND_FONTS: readonly BrandFont[] = [
	{
		credit: "Golos Text by Paratype",
		fontClass: "font-wordmark font-black tracking-tight",
		href: "https://fonts.google.com/specimen/Golos+Text",
		licence: "Free to use under the SIL Open Font License.",
		name: "Golos Text",
		sample: "Megacharged",
		use: "The wordmark in weight 900, and all running text and small labels.",
	},
	{
		credit: "mocoSans, from Supercell's mo.co fan kit",
		fontClass: "moco-display",
		href: "https://fankit.supercell.com/d/jJRTUnSYjjVX/font",
		licence:
			"Supercell's font, used under their Fan Content Policy. It is not in this kit and never sets the wordmark.",
		name: "mocoSans",
		sample: "Boss hunt",
		use: "Titles, buttons and tags on the site, as in the game.",
	},
];

/** Clear space around the logo, as a share of the mark's height. */
export const CLEAR_SPACE = 0.5;
/** The smallest sizes the logo stays readable at, in pixels. */
export const MIN_MARK_PX = 16;
export const MIN_LOGO_PX = 100;
