"use client";

import { cn } from "@mocodb/ui/lib/utils";
import { ChevronUpIcon, RouteIcon } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";

import { NOTE } from "@/components/screen/panel-styles";
import type { StagePlace } from "@/lib/map/model";
import { FINAL_TAG, plateNumber } from "@/lib/map/plate-spots";
import { routePlaces } from "@/lib/map/story";

/**
 * The route of a story map, as a panel of its own that floats over the map's
 * right side: every area in the order a player travels them, with the same
 * numbered disc as its plate on the map. Where an area is too small for its
 * name at the current zoom (a part map such as Temple Interior), the map
 * shows its number alone, and this list says which name that number is. A
 * row opens the area's own map, as its plate does. Data without the story
 * steps has no route (lib/map/story.ts, routePlaces).
 *
 * The panel folds to a button. It starts unfolded where the map has room
 * beside it and folded where it has not (a phone, or a laptop with a record
 * open), and the map's fits keep clear of it while it is unfolded
 * (SIDE_CLEAR in stage-fit.ts). Look: map-labels.css (.moco-story-route;
 * `data-role` main, between or final).
 */

const ROLE_TAG: Partial<Record<NonNullable<StagePlace["role"]>, string>> = {
	between: "In-between",
	final: FINAL_TAG,
};

/** The map is this wide, in pixels, where the unfolded list leaves it enough room. */
const ROOMY_PX = 760;

/** The reader's fold or unfold, and the kind of room the map had then. */
interface Choice {
	open: boolean;
	roomy: boolean;
}

type Mode = "auto" | "folded" | "open";

/**
 * Whether the list shows: the reader's last press while the map keeps its
 * kind of room, else by the room. "auto" before the first measure, when CSS
 * decides by the window's width so nothing jumps as the page starts.
 */
function modeOf(roomy: boolean | undefined, choice: Choice | undefined): Mode {
	if (roomy === undefined) {
		return "auto";
	}
	const open = choice?.roomy === roomy ? choice.open : roomy;
	return open ? "open" : "folded";
}

const BUTTON_SHOWN: Record<Mode, string> = {
	auto: "lg:hidden",
	folded: "",
	open: "hidden",
};
const LIST_SHOWN: Record<Mode, string> = {
	auto: "max-lg:hidden",
	folded: "hidden",
	open: "",
};

/** True while the map (the panel's parent) is wide enough for the unfolded list; undefined until measured. */
function useRoomy(ref: RefObject<HTMLElement | null>): boolean | undefined {
	const [roomy, setRoomy] = useState<boolean | undefined>(undefined);
	useEffect(() => {
		const canvas = ref.current?.parentElement;
		if (!canvas) {
			return;
		}
		const read = () => setRoomy(canvas.clientWidth >= ROOMY_PX);
		read();
		const observer = new ResizeObserver(read);
		observer.observe(canvas);
		return () => observer.disconnect();
	}, [ref]);
	return roomy;
}

function RouteRow({
	onOpen,
	place,
}: {
	onOpen: (param: string) => void;
	place: StagePlace;
}) {
	const tag = place.role ? ROLE_TAG[place.role] : undefined;
	return (
		<li>
			<button
				className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60"
				data-role={place.role}
				onClick={() => onOpen(place.param)}
				title={`Open ${place.name} on its own`}
				type="button"
			>
				<span className="moco-story-code shrink-0 font-black font-heading">
					{plateNumber(place)}
				</span>
				<span className="min-w-0 flex-1 text-balance break-words font-semibold text-sm leading-tight">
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
}

function RoutePanel({
	onOpen,
	picked,
	route,
}: {
	onOpen: (param: string) => void;
	picked: boolean;
	route: readonly StagePlace[];
}) {
	const root = useRef<HTMLDivElement>(null);
	const unfold = useRef<HTMLButtonElement>(null);
	const fold = useRef<HTMLButtonElement>(null);
	/** A press folded or unfolded the list: the keyboard's place moves with it. */
	const pressed = useRef<boolean>(false);
	const roomy = useRoomy(root);
	const [choice, setChoice] = useState<Choice | undefined>(undefined);
	// Without room beside the map, a picked pin's card takes the list's place.
	const [wasPicked, setWasPicked] = useState(picked);
	if (picked !== wasPicked) {
		setWasPicked(picked);
		if (picked && roomy === false) {
			setChoice({ open: false, roomy: false });
		}
	}
	const mode = modeOf(roomy, choice);

	useEffect(() => {
		if (!pressed.current) {
			return;
		}
		pressed.current = false;
		(mode === "open" ? fold : unfold).current?.focus();
	}, [mode]);

	const press = (open: boolean) => {
		if (roomy === undefined) {
			return;
		}
		pressed.current = true;
		setChoice({ open, roomy });
	};

	return (
		<div
			className="pointer-events-none absolute top-3 right-[3.75rem] bottom-3 left-3 z-10 flex flex-col items-end *:pointer-events-auto max-lg:bottom-[7.5rem]"
			ref={root}
		>
			<button
				aria-expanded={false}
				className={cn(
					"moco-island flex h-11 items-center gap-2 rounded-full pr-5 pl-4 font-black font-heading text-foreground text-sm uppercase tracking-wide outline-none focus-visible:ring-3 focus-visible:ring-ring/60 active:scale-[0.97]",
					BUTTON_SHOWN[mode]
				)}
				onClick={() => press(true)}
				ref={unfold}
				title="Show the route"
				type="button"
			>
				<RouteIcon
					aria-hidden="true"
					className="size-4 stroke-[2.75] text-heading-accent"
				/>
				Route
			</button>
			<section
				aria-label="Route"
				className={cn(
					"moco-island moco-story-route flex max-h-full min-h-0 w-72 max-w-full flex-col gap-1 overflow-hidden rounded-[1.5rem] p-2 text-card-foreground",
					LIST_SHOWN[mode]
				)}
				// Fits, zooms and reveals keep the map clear of the unfolded list (SIDE_CLEAR in stage-fit.ts).
				data-map-side-clear="right"
			>
				<header className="flex shrink-0 items-center gap-2 pl-2">
					<RouteIcon
						aria-hidden="true"
						className="size-4 shrink-0 stroke-[2.5] text-heading-accent"
					/>
					<h3 className="font-black font-heading text-foreground text-sm uppercase tracking-wide">
						Route
					</h3>
					<span className={cn(NOTE, "min-w-0 flex-1 truncate")}>
						{route.length} areas, in order
					</span>
					<button
						aria-expanded={true}
						aria-label="Fold the route"
						className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60"
						onClick={() => press(false)}
						ref={fold}
						title="Fold the route"
						type="button"
					>
						<ChevronUpIcon className="size-4.5 stroke-[2.25]" />
					</button>
				</header>
				<ol className="scroll-lane flex min-h-0 flex-col gap-0.5 overflow-y-auto">
					{route.map((place) => (
						<RouteRow key={place.param} onOpen={onOpen} place={place} />
					))}
				</ol>
			</section>
		</div>
	);
}

export function StoryRoute({
	onOpen,
	picked,
	places,
}: {
	onOpen: (param: string) => void;
	/** A pin is picked and its card is up. */
	picked: boolean;
	places: readonly StagePlace[];
}) {
	const route = routePlaces(places);
	if (route.length === 0) {
		return null;
	}
	return <RoutePanel onOpen={onOpen} picked={picked} route={route} />;
}
