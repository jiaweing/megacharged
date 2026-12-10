import type { StagePlace, StoryRoute } from "@/lib/map/model";

import { UNIT } from "@/lib/map/zoom-level";

import { GroundPicture } from "./ground-picture";

/**
 * The ground of a story map: every area of the campaign where the campaign
 * layout puts it, drawn like an area's own map, and the story's paths between
 * them, each from one teleport gate to the gate it links to. Sits under the
 * pins. The outline of each area is ./story-areas.tsx, its name plate
 * ./story-plates.tsx.
 */
export function StoryGround({
	places,
	routes,
}: {
	places: StagePlace[];
	routes: readonly StoryRoute[];
}) {
	return (
		<>
			{places.map((place) => (
				<GroundPicture
					ground={place.ground}
					key={place.param}
					style={{
						height: place.h * UNIT,
						left: place.x * UNIT,
						top: place.y * UNIT,
						width: place.w * UNIT,
					}}
				/>
			))}
			<svg aria-hidden="true" className="moco-story-routes">
				{routes.map(({ from, points: [p, q], to }) => (
					<line
						data-from={places[from]?.code}
						data-to={places[to]?.code}
						key={`${from}-${to}`}
						vectorEffect="non-scaling-stroke"
						x1={p.x * UNIT}
						x2={q.x * UNIT}
						y1={p.y * UNIT}
						y2={q.y * UNIT}
					/>
				))}
			</svg>
		</>
	);
}
