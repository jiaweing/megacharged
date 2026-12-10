/**
 * The Chaos outline: a purple gradient line around the icon of every Chaos
 * monster, on the map pins, the legend, search results, lists and record
 * panels alike.
 *
 * The line follows the icon's own shape: the filter grows the icon's alpha
 * by a few pixels and fills that ring with the gradient, then draws the icon
 * on top. packages/ui chaos.css puts it on every <img> of a Chaos icon by its
 * URL (/api/art/icon/<kind>/chaos-<name>/...), so no list or pin has to know
 * which records are Chaos. The game names each Chaos monster after its base
 * with "Chaos " in front, which gives the "chaos-" slugs (tools/extract
 * src/import/chaos.ts).
 *
 * The filters live once per page, in the root layout.
 */

/** Filter ids, as chaos.css names them. */
export const CHAOS_OUTLINE_IDS = {
	/** Icons up to about 64 px: pins, legend rows, search rows. */
	small: "moco-chaos-outline",
	/** Large pictures: record panels and record tiles. */
	large: "moco-chaos-outline-lg",
} as const;

/** Outline width in CSS pixels per filter. */
export const CHAOS_OUTLINE_RADIUS = { large: 3.5, small: 2 } as const;

/**
 * Light pink to the site's Chaos purple (--moco-pink, --moco-purple) to a
 * deep violet, corner to corner.
 */
export const CHAOS_OUTLINE_STOPS = ["#f96dfa", "#b840fa", "#6d28d9"] as const;

const gradientSvg = (): string => {
	const stops = CHAOS_OUTLINE_STOPS.map(
		(color, i) =>
			`<stop offset='${i / (CHAOS_OUTLINE_STOPS.length - 1)}' stop-color='${color}'/>`
	).join("");
	return `<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16' preserveAspectRatio='none'><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>${stops}</linearGradient><rect width='16' height='16' fill='url(#g)'/></svg>`;
};

/** The gradient as a data URL the filter paints the ring with. */
export const CHAOS_OUTLINE_PAINT = `data:image/svg+xml,${encodeURIComponent(gradientSvg())}`;

function OutlineFilter({ id, radius }: { id: string; radius: number }) {
	return (
		<filter
			colorInterpolationFilters="sRGB"
			height="150%"
			id={id}
			width="150%"
			x="-25%"
			y="-25%"
		>
			<feMorphology
				in="SourceAlpha"
				operator="dilate"
				radius={radius}
				result="grown"
			/>
			<feImage
				href={CHAOS_OUTLINE_PAINT}
				preserveAspectRatio="none"
				result="paint"
			/>
			<feComposite in="paint" in2="grown" operator="in" result="ring" />
			<feMerge>
				<feMergeNode in="ring" />
				<feMergeNode in="SourceGraphic" />
			</feMerge>
		</filter>
	);
}

/** The outline filters, drawn nowhere. Put once on each page. */
export function ChaosOutlineDefs() {
	return (
		<svg
			aria-hidden="true"
			focusable="false"
			height="0"
			style={{ height: 0, overflow: "hidden", position: "absolute", width: 0 }}
			width="0"
		>
			<defs>
				<OutlineFilter
					id={CHAOS_OUTLINE_IDS.small}
					radius={CHAOS_OUTLINE_RADIUS.small}
				/>
				<OutlineFilter
					id={CHAOS_OUTLINE_IDS.large}
					radius={CHAOS_OUTLINE_RADIUS.large}
				/>
			</defs>
		</svg>
	);
}
