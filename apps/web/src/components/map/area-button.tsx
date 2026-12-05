import { cn } from "@mocodb/ui/lib/utils";
import { ChevronDownIcon } from "lucide-react";

import { PlacePicture } from "@/components/game/place-picture";
import type { Stage } from "@/lib/map/model";

/** The shape of the map's ground, white on violet. */
function ShapeTile({ className, url }: { className?: string; url?: string }) {
	const mask = url ? `url("${url}") center / contain no-repeat` : undefined;
	return (
		<span
			aria-hidden="true"
			className={cn(
				"relative shrink-0 overflow-hidden rounded-xl bg-moco-violet",
				className
			)}
		>
			{mask ? (
				<span
					className="absolute inset-1 bg-white"
					style={{ mask, WebkitMask: mask }}
				/>
			) : null}
		</span>
	);
}

/**
 * The name plate of the map on screen. Opens the map picker. The side panel
 * shows it with the game's picture of the place on top; on a phone it is one
 * row over the map.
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
	const place = [stage.world, stage.variant].filter(Boolean).join(", ");
	const tall = Boolean(stage.coverUrl) && !compact;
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
					className="aspect-[5/2] w-full"
					coverUrl={stage.coverUrl}
					stamp={false}
				/>
			) : null}
			<span
				className={cn(
					"flex w-full min-w-0 items-center gap-3",
					compact ? "h-12 py-1.5 pr-3 pl-1.5" : "p-2.5 pr-3.5"
				)}
			>
				{compact && stage.coverUrl ? (
					<PlacePicture
						className="size-9 shrink-0 rounded-xl"
						coverUrl={stage.coverUrl}
						stamp={false}
					/>
				) : (
					<ShapeTile
						className={compact ? "size-9" : "size-12"}
						url={stage.ground.maskUrl}
					/>
				)}
				<span className="flex min-w-0 flex-1 flex-col gap-1">
					{place && !compact ? (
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
