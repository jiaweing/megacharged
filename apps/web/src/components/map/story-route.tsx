import { HEAD } from "@/components/screen/panel-styles";
import type { StagePlace } from "@/lib/map/model";
import { FINAL_TAG, plateNumber } from "@/lib/map/plate-spots";
import { routePlaces } from "@/lib/map/story";

/**
 * Every area of a story map in the order a player travels them, with the
 * same numbered disc as its plate on the map. Where an area is too small for
 * its name at the current zoom (a part map such as Temple Interior), the map
 * shows its number alone, and this list says which name that number is.
 * A row opens the area's own map, as its plate does. Data without the story
 * steps has no route list (lib/map/story.ts, routePlaces). Look:
 * map-labels.css (.moco-story-route; `data-role` main, between or final).
 */

const ROLE_TAG: Partial<Record<NonNullable<StagePlace["role"]>, string>> = {
	between: "In-between",
	final: FINAL_TAG,
};

export function StoryRoute({
	onOpen,
	places,
}: {
	onOpen: (param: string) => void;
	places: readonly StagePlace[];
}) {
	const route = routePlaces(places);
	if (route.length === 0) {
		return null;
	}
	return (
		<section className="moco-story-route flex flex-col gap-2">
			<h3 className={HEAD}>Route</h3>
			<ol className="flex flex-col gap-1">
				{route.map((place) => {
					const tag = place.role ? ROLE_TAG[place.role] : undefined;
					return (
						<li key={place.param}>
							<button
								className="flex w-full items-center gap-2.5 rounded-lg bg-muted px-2 py-1.5 text-left text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
								data-role={place.role}
								onClick={() => onOpen(place.param)}
								title={`Open ${place.name} on its own`}
								type="button"
							>
								<span className="moco-story-code shrink-0 font-black font-heading">
									{plateNumber(place)}
								</span>
								<span className="min-w-0 flex-1 truncate font-semibold text-sm">
									{place.name}
								</span>
								{tag ? (
									<span className="moco-story-route-tag shrink-0 font-bold font-label text-[0.7rem] uppercase tracking-wider">
										{tag}
									</span>
								) : null}
							</button>
						</li>
					);
				})}
			</ol>
		</section>
	);
}
