import type { Ground } from "./model";
import { levelRange, UNIT } from "./zoom-level";

/**
 * The map's ground is drawn as one flat grey shape (packages/ui map.css
 * .moco-ground-art), so of the game's 2,000 to 3,200 pixel wide art only the
 * outline shows. /ground/<size>/<kind>/<slug>.webp (./ground-encode.ts) sends
 * that outline alone, in the widths below: about a tenth of the bytes on a
 * phone. "full" is the art as it is. The browser picks the width from
 * `srcset` and `sizes`. Pure.
 */

/** Widths the outline comes in, in pixels, besides the art's own ("full"). */
export const GROUND_WIDTHS = [384, 768] as const;

export type GroundSize = `${(typeof GROUND_WIDTHS)[number]}` | "full";

/** Where the API keeps the art; what follows is `<kind>/<slug>.webp?v=...`. */
const ART_PATH = "/api/art/map/";

/** Address of the outline of the art at `path` (an API path), or nothing for a path of another shape. */
export const groundUrl = (
	path: string,
	size: GroundSize
): string | undefined =>
	path.startsWith(ART_PATH)
		? `/ground/${size}/${path.slice(ART_PATH.length)}`
		: undefined;

/** The `srcset` of a ground's outline; none when the API told no path or width. */
export function groundSrcSet({ art }: Ground): string | undefined {
	if (!art) {
		return;
	}
	const full = groundUrl(art.path, "full");
	if (!full) {
		return;
	}
	const sources: string[] = [];
	for (const width of GROUND_WIDTHS) {
		if (width < art.width) {
			sources.push(`${groundUrl(art.path, `${width}`)} ${width}w`);
		}
	}
	return [...sources, `${full} ${art.width}w`].join(", ");
}

/** What the map says of itself to its grounds: its zoom level and its size in world pixels. */
export interface GroundView {
	/** Not finite before the map is laid out (the server's page). */
	level: number;
	worldH: number;
	worldW: number;
}

const percent = (share: number): number => Math.ceil(share * 1000) / 10;

/**
 * How wide a ground of `width` world pixels shows on screen, for `sizes`.
 * Before the map is laid out it is the whole map fitted in the window; after
 * that, the widest the ground gets at this zoom level, so a pinch inside a
 * level never asks for another file.
 */
export function groundSizes(
	width: number,
	{ level, worldH, worldW }: GroundView
): string {
	return Number.isFinite(level)
		? `${Math.ceil((width / UNIT) * levelRange(level).hi)}px`
		: `min(${percent(width / worldW)}vw, ${percent(width / worldH)}vh)`;
}
