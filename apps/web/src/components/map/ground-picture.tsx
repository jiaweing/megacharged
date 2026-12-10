import { cn } from "@mocodb/ui/lib/utils";
import { type CSSProperties, createContext, useContext } from "react";

import type { Ground } from "@/lib/map/model";

/**
 * "low" when a list or record panel opens over the map with the page: the
 * panel's pictures are what the reader looks at first, so the map's art
 * waits behind them on a slow connection.
 */
export const GroundPriority = createContext<"low" | undefined>(undefined);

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
	const className = cn("absolute", ground.flipped && "moco-ground-flipped");
	const { artUrl, maskUrl } = ground;
	if (artUrl) {
		return (
			<div aria-hidden="true" className={className} style={style}>
				{/* biome-ignore lint/performance/noImgElement: map art comes from the game API at its own size */}
				<img
					alt=""
					className="moco-ground-art"
					decoding="async"
					draggable={false}
					fetchPriority={priority}
					height={style.height}
					src={artUrl}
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
