import type { CSSProperties } from "react";

import type { PlacedLabels } from "@/lib/map/label-items";
import type { StagePlace } from "@/lib/map/model";
import { FINAL_TAG, plateNumber } from "@/lib/map/plate-spots";
import { UNIT } from "@/lib/map/zoom-level";

/**
 * The name plate of each area of a story map, which opens the area's own
 * map. Plates are placed with every other name of the map (lib/map
 * label-items.ts), always on the area's own ground (lib/map/plate-spots.ts):
 * nearest the spot where the game writes the area's name; whole, else the
 * number alone (`data-form="code"`), else not at this zoom. Look:
 * packages/ui map-labels.css (.moco-story-plate); `data-role` and
 * `data-order` say the area's place in the story.
 */

/** What the plate says of an area's role, for its accessible name and tip. */
const ROLE_TEXT: Record<NonNullable<StagePlace["role"]>, string> = {
	between: "in-between area",
	final: "final area",
	main: "area",
};

const describe = (place: StagePlace): string =>
	[
		`${plateNumber(place)}. ${place.name}`,
		place.role ? ROLE_TEXT[place.role] : undefined,
		place.order ? `story step ${place.order}` : undefined,
	]
		.filter(Boolean)
		.join(", ");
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
						aria-label={`Open the map of ${describe(place)}`}
						className="moco-story-plate"
						data-form={spot.form}
						data-order={place.order}
						data-role={place.role}
						data-side={spot.side}
						key={place.param}
						onClick={() => onOpen?.(place.param)}
						style={
							{
								"--label-dx": `${spot.dx}px`,
								"--label-dy": `${spot.dy}px`,
								"--label-w": `${spot.hw * 2}px`,
								translate: `${spot.x * UNIT}px ${spot.y * UNIT}px`,
							} as CSSProperties
						}
						title={`Open ${place.name} on its own (${describe(place)})`}
						type="button"
					>
						<span className="moco-story-code">{plateNumber(place)}</span>
						<span className="moco-story-name">{place.name}</span>
						{place.role === "final" ? (
							<span className="moco-story-tag">{FINAL_TAG}</span>
						) : null}
					</button>
				);
			})}
		</div>
	);
}
