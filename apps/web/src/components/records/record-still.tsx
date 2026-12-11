"use client";

import type { StillArt } from "@mocodb/game-data/art";
import { cn } from "@mocodb/ui/lib/utils";
import { type CSSProperties, type ReactNode, useState } from "react";

import { stillSources } from "./record-art";

/**
 * The still of a record's 3D model on its own, for the places that show a
 * record smaller than a card (search results, who lives in an area) and for
 * the poster under the live model of a record. Like the card's picture
 * (record-media.tsx) it keeps its square, shows the blur and colour of the
 * still until it has loaded, and uses the same design hooks
 * (packages/ui/src/styles/records.css). When the still fails to load,
 * `fallback` (the record's 2D art) takes its place.
 */
export function RecordStill({
	alt = "",
	className,
	eager = false,
	fallback = null,
	lead = false,
	sizes,
	still,
}: {
	/** Empty where the record's name is next to the picture. */
	alt?: string;
	className?: string;
	/** Load at once: seen without scrolling. */
	eager?: boolean;
	/** Shown when the still does not load. */
	fallback?: ReactNode;
	/** Load before everything else: the largest picture of the page. */
	lead?: boolean;
	/** The width the still takes on the page. */
	sizes: string;
	still: StillArt;
}) {
	const [loaded, setLoaded] = useState(false);
	const [failed, setFailed] = useState(false);
	if (failed) {
		return fallback;
	}
	const { src, srcSet } = stillSources(still);
	const style = {
		"--record-still-blur": `url("${still.blur}")`,
		"--record-still-color": still.color,
	} as CSSProperties;
	const image = (
		// biome-ignore lint/performance/noImgElement: stills come from the game API at their final sizes
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: load and error are image events, not interactions
		<img
			alt={alt}
			className="moco-record-still absolute inset-0 size-full object-contain"
			decoding="async"
			fetchPriority={lead ? "high" : undefined}
			height={still.height}
			loading={eager ? "eager" : "lazy"}
			onError={() => setFailed(true)}
			onLoad={() => setLoaded(true)}
			ref={(node) => {
				if (node?.complete && node.naturalWidth > 0) {
					setLoaded(true);
				}
			}}
			sizes={sizes}
			src={src}
			srcSet={srcSet}
			width={still.width}
		/>
	);
	return (
		<span
			className={cn(
				"moco-record-media relative isolate block aspect-square shrink-0 overflow-hidden",
				className
			)}
			data-loaded={loaded ? "" : undefined}
			data-media="still"
			style={style}
		>
			{image}
		</span>
	);
}
