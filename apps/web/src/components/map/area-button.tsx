import { cn } from "@mocodb/ui/lib/utils";
import { ChevronDownIcon, RouteIcon } from "lucide-react";

import { PlacePicture } from "@/components/game/place-picture";
import type { Stage } from "@/lib/map/model";

/** The shape of the map's ground, white on violet. */
function ShapeTile({
	className,
	story = false,
	url,
}: {
	className?: string;
	/** A story map has no one shape: it shows the route sign instead. */
	story?: boolean;
	url?: string;
}) {
	const mask = url ? `url("${url}") center / contain no-repeat` : undefined;
	return (
		<span
			aria-hidden="true"
			className={cn(
				"relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-moco-purple",
				className
			)}
		>
			{story ? <RouteIcon className="size-1/2 stroke-3 text-white" /> : null}
			{mask ? (
				<span
					className="absolute inset-1 bg-white"
					style={{ mask, WebkitMask: mask }}
				/>
			) : null}
		</span>
	);
}

/** "Campaign 3": the campaign has no name of its own in the game's texts. */
const NUMBERED_CAMPAIGN = /^campaign \d+$/i;
const CAMPAIGN_WORD = /campaign/i;

/**
 * The small line over the map's name. A campaign's story map and the campaign
 * copies of its areas go by the campaign's name ("Dragonling World campaign"),
 * which already names the world; other maps by world and variant.
 */
function placeLine(stage: Stage): string {
	const { campaign, places, variant, world } = stage;
	if (places) {
		return "Campaign story map";
	}
	if (campaign && variant && CAMPAIGN_WORD.test(variant)) {
		return NUMBERED_CAMPAIGN.test(campaign) ? campaign : `${campaign} campaign`;
	}
	return [world, variant].filter(Boolean).join(", ");
}

/**
 * The name plate of the map on screen, with the game's picture of the place
 * on top. Opens the map picker. The same card on every screen; on a phone
 * (`compact`) the picture is a thin strip so the map keeps its room.
 */
export function AreaButton({
	className,
	compact = false,
	onClick,
	stage,
}: {
	className?: string;
	compact?: boolean;
	onClick: () => void;
	stage: Stage;
}) {
	const place = placeLine(stage);
	const tall = Boolean(stage.coverUrl);
	return (
		<button
			aria-haspopup="dialog"
			className={cn(
				"group flex min-w-0 shrink-0 flex-col overflow-hidden rounded-2xl bg-secondary text-left text-secondary-foreground shadow-[0_5px_0_var(--secondary-lip)] outline-none transition-[translate,box-shadow] duration-100 hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-[3px] active:shadow-[0_2px_0_var(--secondary-lip)] motion-reduce:transition-none",
				className
			)}
			onClick={onClick}
			type="button"
		>
			{tall ? (
				<PlacePicture
					className={cn("w-full", compact ? "aspect-[6/1]" : "aspect-[5/2]")}
					coverUrl={stage.coverUrl}
					stamp={false}
				/>
			) : null}
			<span
				className={cn(
					"flex w-full min-w-0 items-center gap-3",
					compact ? "p-1.5 pr-3" : "p-2.5 pr-3.5"
				)}
			>
				<ShapeTile
					className={compact ? "size-9" : "size-12"}
					story={Boolean(stage.places)}
					url={stage.ground.maskUrl}
				/>
				<span className="flex min-w-0 flex-1 flex-col gap-1">
					{place ? (
						<span className="truncate font-black font-heading text-[0.68rem] uppercase leading-none tracking-wider opacity-75">
							{place}
						</span>
					) : null}
					<span
						className={cn(
							"truncate font-black font-heading uppercase leading-none tracking-tight",
							compact ? "text-base" : "text-lg"
						)}
					>
						{stage.name}
					</span>
				</span>
				<span className="sr-only">Pick another map</span>
				<ChevronDownIcon
					aria-hidden="true"
					className="size-5 shrink-0 stroke-3 transition-transform group-hover:translate-y-0.5"
				/>
			</span>
		</button>
	);
}
