import type { CSSProperties } from "react";

import type { StagePlace } from "@/lib/map/model";

import { UNIT } from "./stage-model";

/** One area's ground at its place on the story map, drawn like an area's own map. */
function PlaceGround({ place }: { place: StagePlace }) {
	const box = {
		height: place.h * UNIT,
		left: place.x * UNIT,
		top: place.y * UNIT,
		width: place.w * UNIT,
	};
	const { artUrl, maskUrl } = place.ground;
	if (artUrl) {
		return (
			<div aria-hidden="true" className="absolute" style={box}>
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
			className="absolute"
			style={{ ...box, "--mask": `url("${maskUrl}")` } as CSSProperties}
		>
			<div className="moco-ground-lip" />
			<div className="moco-ground-fill" />
		</div>
	);
}

/**
 * The ground of a story map: every area of the campaign where the campaign
 * layout puts it, the story's paths between them, and a name plate on each
 * area that opens the area's own map. Sits under the pins.
 */
export function StoryGround({
	onOpen,
	places,
	routes,
}: {
	onOpen: (param: string) => void;
	places: StagePlace[];
	routes: [number, number][];
}) {
	const centre = (place: StagePlace) => ({
		x: (place.x + place.w / 2) * UNIT,
		y: (place.y + place.h / 2) * UNIT,
	});
	return (
		<>
			{places.map((place) => (
				<PlaceGround key={place.param} place={place} />
			))}
			<svg aria-hidden="true" className="moco-story-routes">
				{routes.map(([from, to]) => {
					const a = places[from];
					const b = places[to];
					if (!(a && b)) {
						return null;
					}
					const p = centre(a);
					const q = centre(b);
					return (
						<line
							key={`${from}-${to}`}
							vectorEffect="non-scaling-stroke"
							x1={p.x}
							x2={q.x}
							y1={p.y}
							y2={q.y}
						/>
					);
				})}
			</svg>
			{places.map((place) => (
				<button
					aria-label={`Open the map of ${place.code}. ${place.name}`}
					className="moco-story-plate"
					key={`plate-${place.param}`}
					onClick={() => onOpen(place.param)}
					style={{
						left: (place.x + place.w / 2) * UNIT,
						top: place.y * UNIT,
					}}
					title={`Open ${place.name} on its own`}
					type="button"
				>
					<span className="moco-story-code">{place.code}</span>
					<span className="moco-story-name">{place.name}</span>
				</button>
			))}
		</>
	);
}
