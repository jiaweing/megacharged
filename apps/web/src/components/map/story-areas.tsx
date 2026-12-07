import { type CSSProperties, useMemo } from "react";

import type { StagePlace } from "@/lib/map/model";
import { areaOutlinePath } from "@/lib/map/zone-render";
import { UNIT } from "@/lib/map/zoom-level";

/**
 * Each area of a story map drawn as its real shape: the outer edge of its
 * walkable ground, traced from its map's tile grid, where the campaign layout
 * puts it. One SVG in tile units in the map's moving layer, over the zones'
 * shapes and under the pins; outlines are simplified per zoom level, like
 * the zones'.
 * Decorative: the plate of each area (./story-plates.tsx) is what opens it.
 *
 * Look: map-story.css in packages/ui. Hooks per area: `data-code` (the game's
 * number), `data-order` (place in the story), `data-role` (main, between,
 * final).
 */
export function StoryAreas({
	level,
	places,
	worldH,
	worldW,
}: {
	/** Zoom level (lib/map/zoom-level.ts). */
	level: number;
	/** The story map's areas; none on an area's own map. */
	places?: readonly StagePlace[];
	worldH: number;
	worldW: number;
}) {
	const paths = useMemo(
		() =>
			(places ?? []).map((place) =>
				place.outline
					? areaOutlinePath(place.outline, Number.isFinite(level) ? level : 0)
					: ""
			),
		[level, places]
	);
	if (!(places && paths.some(Boolean))) {
		return null;
	}
	return (
		<svg
			aria-hidden="true"
			className="moco-story-areas"
			height={worldH}
			preserveAspectRatio="none"
			style={{ "--zone-unit": UNIT } as CSSProperties}
			viewBox={`0 0 ${worldW / UNIT} ${worldH / UNIT}`}
			width={worldW}
		>
			{places.map((place, i) =>
				paths[i] ? (
					<path
						className="moco-story-area"
						d={paths[i]}
						data-code={place.code}
						data-order={place.order}
						data-role={place.role}
						fillRule="evenodd"
						key={place.param}
					/>
				) : null
			)}
		</svg>
	);
}
