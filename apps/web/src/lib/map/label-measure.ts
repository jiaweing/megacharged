/**
 * Sizes of the names on the map, in screen pixels, from the styles that draw
 * them (packages/ui map-labels.css, map-zones.css and map.css). The names are
 * placed from these boxes (./label-place.ts) and drawn at exactly this width,
 * so a box on screen is the box that was placed.
 */

export interface TextStyle {
	/** CSS font size, px. */
	font: number;
	/** Height of the drawn box, px. */
	height: number;
	/** Widest the box may get, px; a longer name ends in an ellipsis. */
	max?: number;
	/** Padding left and right together, px. */
	pad: number;
	/** CSS letter spacing, in em. */
	spacing: number;
}

/** A pin's name (map-labels.css .moco-pin-label). */
export const PIN_NAME: TextStyle = {
	font: 10.5,
	height: 13,
	max: 136,
	pad: 4,
	spacing: 0.02,
};

/** A zone's name (map-zones.css .moco-zone-label: 11px, line height 1.1, padding 2px 4px). */
export const ZONE_NAME: TextStyle = {
	font: 11,
	height: 17,
	pad: 8,
	spacing: 0.02,
};

/** The name on a story map plate (map.css .moco-story-name: 12px, padding right 6px). */
export const PLATE_NAME: TextStyle = {
	font: 12,
	height: 12,
	pad: 6,
	spacing: 0.02,
};
/** The "Final" tag on the last area's plate (map-labels.css .moco-story-tag). */
export const PLATE_TAG: TextStyle = {
	font: 10,
	height: 10,
	pad: 14,
	spacing: 0.06,
};

/** Width of a text's box in screen pixels, padding included. */
export type Measure = (text: string, style: TextStyle) => number;

/** Average width of a capital of the heading font, as a share of its size. */
const CHAR_EM = 0.66;

const capped = (width: number, style: TextStyle): number =>
	Math.ceil(Math.min(style.max ?? Number.POSITIVE_INFINITY, width));

/** Width estimated from the length; the server and tests use it, and the browser until its font is ready. */
export const estimateWidth: Measure = (text, style) =>
	capped(
		text.length * style.font * (CHAR_EM + style.spacing) + style.pad,
		style
	);

/**
 * Width measured with the page's own font (the browser only). `family` is the
 * CSS font family of the names (`--font-moco-heading`). Names are upper case
 * and heavy (900) as drawn. Results are kept per text and style.
 */
export function canvasMeasure(family: string): Measure {
	const context = document.createElement("canvas").getContext("2d");
	if (!context) {
		return estimateWidth;
	}
	const known = new Map<string, number>();
	return (text, style) => {
		const key = `${style.font}|${text}`;
		let width = known.get(key);
		if (width === undefined) {
			context.font = `900 ${style.font}px ${family}`;
			const upper = text.toUpperCase();
			width =
				context.measureText(upper).width +
				upper.length * style.spacing * style.font;
			known.set(key, width);
		}
		return capped(width + style.pad + 1, style);
	};
}
