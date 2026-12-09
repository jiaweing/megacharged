import { cn } from "@mocodb/ui/lib/utils";
import type { CSSProperties } from "react";

import type { StagePlace, StoryRoute } from "@/lib/map/model";

import { UNIT } from "@/lib/map/zoom-level";

/**
 * One area's ground at its place on the story map, drawn like an area's own
 * map. Turned with the story map (lib/map/story-shift.ts), its pictures are
 * drawn a half turn round in their box.
 */
function PlaceGround({ place }: { place: StagePlace }) {
	const box = {
		height: place.h * UNIT,
		left: place.x * UNIT,
		top: place.y * UNIT,
		width: place.w * UNIT,
	};
	const className = cn("absolute", place.turned && "moco-ground-turned");
	const { artUrl, maskUrl } = place.ground;
	if (artUrl) {
		return (
			<div aria-hidden="true" className={className} style={box}>
				{/* biome-ignore lint/performance/noImgElement: map art comes from the game API at its own size */}
				<img
					alt=""
					className="moco-ground-art"
					decoding="async"
					draggable={false}
					height={box.height}
					src={artUrl}
					width={box.width}
				/>
			</div>
		);
	}
	if (!maskUrl) {
		return null;
	}
	return (
		<div
			aria-hidden="true"
			className={className}
			style={{ ...box, "--mask": `url("${maskUrl}")` } as CSSProperties}
		>
			<div className="moco-ground-lip" />
			<div className="moco-ground-fill" />
		</div>
	);
}

/**
 * The ground of a story map: every area of the campaign where the campaign
 * layout puts it and the story's paths between them, each from one teleport
 * gate to the gate it links to. Sits under the pins. The outline of each area
 * is ./story-areas.tsx, its name plate ./story-plates.tsx.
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
				<PlaceGround key={place.param} place={place} />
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
