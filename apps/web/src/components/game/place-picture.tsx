import { cn } from "@mocodb/ui/lib/utils";
import type { CSSProperties } from "react";

import { mapFlipClass } from "@/lib/map/story-shift";

const cutOut = (url: string): CSSProperties => {
	const mask = `url("${url}") center / contain no-repeat`;
	return { mask, WebkitMask: mask };
};

/**
 * The picture of an area or rift on a card: the game's own scenic art of the
 * place, with the shape of its map stamped in the corner. Without art the
 * shape stands alone, flipped like the maps (lib/map/story-shift.ts). Put it
 * inside an element with the `group` class to get
 * the hover move.
 */
export function PlacePicture({
	className,
	coverUrl,
	maskUrl,
	stamp = true,
}: {
	className?: string;
	/** Scenic art of the place from the game API. */
	coverUrl?: string;
	/** Layout mask of the walkable ground. */
	maskUrl?: string;
	/** Show the map shape over the art. */
	stamp?: boolean;
}) {
	return (
		<span
			aria-hidden="true"
			className={cn("relative block overflow-hidden bg-moco-plum", className)}
		>
			{coverUrl ? (
				// biome-ignore lint/performance/noImgElement: game art comes from the game API at its final size
				<img
					alt=""
					className="absolute inset-0 size-full object-cover transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none"
					decoding="async"
					height={296}
					loading="lazy"
					src={coverUrl}
					width={640}
				/>
			) : null}
			{coverUrl && maskUrl && stamp ? (
				<span className="absolute right-1.5 bottom-1.5 aspect-square w-[24%] min-w-8 rounded-lg bg-moco-plum/90 p-1">
					<span
						className={cn("block size-full bg-white", mapFlipClass())}
						style={cutOut(maskUrl)}
					/>
				</span>
			) : null}
			{!coverUrl && maskUrl ? (
				<>
					<span
						className={cn(
							"absolute inset-2 translate-y-[3px] bg-moco-night",
							mapFlipClass()
						)}
						style={cutOut(maskUrl)}
					/>
					<span
						className={cn(
							"absolute inset-2 bg-moco-blue transition-colors group-hover:bg-moco-cyan",
							mapFlipClass()
						)}
						style={cutOut(maskUrl)}
					/>
				</>
			) : null}
		</span>
	);
}
