import type { CSSProperties } from "react";

import type { PlacedLabels } from "@/lib/map/label-items";
import type { StagePlace } from "@/lib/map/model";
import { UNIT } from "@/lib/map/zoom-level";

/**
 * The name plate of each area of a story map, which opens the area's own
 * map. Plates are placed with every other name of the map (lib/map
 * label-items.ts): over the area's top edge, else just inside it, else in its
 * middle; whole, else the number alone (`data-form="code"`), else not at this
 * zoom. Look: packages/ui map-labels.css (.moco-story-plate).
 */
export function StoryPlates({
	onOpen,
	placed,
	places,
}: {
	onOpen?: (param: string) => void;
	placed: PlacedLabels["places"];
	places: readonly StagePlace[];
}) {
	return (
		<div className="moco-story-plates">
			{places.map((place) => {
				const spot = placed.get(place.param);
				if (!spot) {
					return null;
				}
				return (
					<button
						aria-label={`Open the map of ${place.code}. ${place.name}`}
						className="moco-story-plate"
						data-form={spot.form}
						data-side={spot.side}
						key={place.param}
						onClick={() => onOpen?.(place.param)}
						style={
							{
								"--label-dx": `${spot.dx}px`,
								"--label-dy": `${spot.dy}px`,
								"--label-w": `${spot.hw * 2}px`,
								left: spot.x * UNIT,
								top: spot.y * UNIT,
							} as CSSProperties
						}
						title={`Open ${place.name} on its own`}
						type="button"
					>
						<span className="moco-story-code">{place.code}</span>
						<span className="moco-story-name">{place.name}</span>
					</button>
				);
			})}
		</div>
	);
}
