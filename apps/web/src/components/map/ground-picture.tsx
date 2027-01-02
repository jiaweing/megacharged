import { cn } from "@mocodb/ui/lib/utils";
import { type CSSProperties, createContext, useContext, useState } from "react";

import {
	type GroundView,
	groundSizes,
	groundSrcSet,
} from "@/lib/map/ground-src";
import type { Ground } from "@/lib/map/model";

/**
 * "low" when a panel (the browse index, a list, a record, a game version)
 * opens over the map with the page: the panel is what the reader looks at
 * first, so the map's art waits behind its pictures on a slow connection, and
 * the page's head does not preload it.
 */
export const GroundPriority = createContext<"low" | undefined>(undefined);

/** The map a ground lies on: how wide the ground shows, so which size of its art to load. */
export const GroundViewContext = createContext<GroundView | undefined>(
	undefined
);

/**
 * The ground under a map's markers: the game's map art when there is one,
 * else our own cut of the layout mask. Fills `style`'s box. A flipped map
 * (lib/map/story-shift.ts) has its data flipped already; its pictures are
 * flipped in their box here, so they lie under the right markers.
 */
export function GroundPicture({
	ground,
	style,
}: {
	ground: Ground;
	/** The box in pixels: absolute left, top, width and height. */
	style: { height: number; left: number; top: number; width: number };
}) {
	const priority = useContext(GroundPriority);
	const view = useContext(GroundViewContext);
	// A size that did not load: the art itself, from the game API, takes over.
	const [whole, setWhole] = useState(false);
	const className = cn("absolute", ground.flipped && "moco-ground-flipped");
	const { artUrl, maskUrl } = ground;
	if (artUrl) {
		const srcSet = view && !whole ? groundSrcSet(ground) : undefined;
		return (
			<div aria-hidden="true" className={className} style={style}>
				{/* biome-ignore lint/performance/noImgElement: map art comes in its own sizes (lib/map/ground-src.ts) */}
				{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: a failed size falls back to the whole art */}
				<img
					alt=""
					className="moco-ground-art"
					decoding="async"
					draggable={false}
					fetchPriority={priority}
					height={style.height}
					onError={srcSet ? () => setWhole(true) : undefined}
					sizes={srcSet && view ? groundSizes(style.width, view) : undefined}
					src={artUrl}
					srcSet={srcSet}
					width={style.width}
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
			style={{ ...style, "--mask": `url("${maskUrl}")` } as CSSProperties}
		>
			<div className="moco-ground-lip" />
			<div className="moco-ground-fill" />
		</div>
	);
}
