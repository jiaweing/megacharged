"use client";

import { cn } from "@mocodb/ui/lib/utils";
import { type CSSProperties, useState } from "react";

import { GlyphMark } from "@/components/map/category-style";
import { KIND_STYLE, PLATE_INK } from "@/lib/kind-style";
import type { Glyph } from "@/lib/map/model";

import {
	type RecordItem,
	type RecordPicture,
	recordPicture,
} from "./record-art";
import type { LiveModel } from "./use-live-model";

/**
 * The square picture of a record card on the game's dark picture plate. Its
 * space is reserved by the aspect ratio, so nothing moves when it loads:
 * a 3D still shows over its own blur and colour until it has loaded, and
 * the live model fades in over it once drawn. Without a model the record's
 * 2D art shows, else the sign of its kind; never an empty box or spinner.
 * Design hooks are in packages/ui/src/styles/records.css.
 */

/** A chaos variant, drawn in the game's magenta chaos skin. */
const CHAOS_NAME = /^chaos /i;

/** The data-chaos hook, set only on a chaos variant's still. */
const chaosHook = (still: boolean, name: string) =>
	still && CHAOS_NAME.test(name) ? "" : undefined;

const withoutModel = (record: RecordItem): RecordPicture =>
	recordPicture({
		...record,
		cardArt: record.cardArt?.still ? undefined : record.cardArt,
		foe: undefined,
		modelUrl: undefined,
		still: undefined,
	});

/** The kind's sign in its plate ink, which one-colour signs take as their colour. */
function Sign({ glyph, record }: { glyph?: Glyph; record: RecordItem }) {
	const { icon: Icon, tone } = KIND_STYLE[record.kind];
	return glyph ? (
		<GlyphMark
			className={cn("moco-record-sign size-[56%]", PLATE_INK[tone])}
			glyph={glyph}
		/>
	) : (
		<Icon
			aria-hidden="true"
			className={cn(
				"moco-record-sign size-[48%] stroke-[2.5]",
				PLATE_INK[tone]
			)}
		/>
	);
}

export function RecordMedia({
	className,
	eager = false,
	glyph,
	lead = false,
	live,
	record,
	sizes,
}: {
	className?: string;
	/** Load the picture at once: a card seen without scrolling. */
	eager?: boolean;
	/** Legend sign of the record's kind, for a record without any art. */
	glyph?: Glyph;
	/** Load the picture before everything else: one of the very first cards. */
	lead?: boolean;
	live: LiveModel;
	record: RecordItem;
	/** `sizes` of the still: the width the picture takes on the page. */
	sizes: string;
}) {
	const [loaded, setLoaded] = useState(false);
	const [failed, setFailed] = useState(false);
	const best = recordPicture(record);
	const picture = failed ? withoutModel(record) : best;
	const still = picture.kind === "still";
	if (picture.kind === "text") {
		// A card without any art has no picture slot (RecordCard, RecordRow).
		return null;
	}
	const style = still
		? ({
				"--record-still-blur": `url("${picture.blur}")`,
				"--record-still-color": picture.color,
			} as CSSProperties)
		: undefined;

	return (
		<span
			className={cn(
				"moco-record-media relative isolate flex aspect-square shrink-0 items-center justify-center overflow-hidden bg-moco-night shadow-[inset_0_-3px_0_rgb(0_0_0/35%)]",
				className
			)}
			data-chaos={chaosHook(Boolean(still), record.name)}
			data-live={still ? live.state : undefined}
			data-loaded={still && loaded ? "" : undefined}
			data-media={picture.kind}
			style={style}
		>
			{picture.kind === "sign" ? <Sign glyph={glyph} record={record} /> : null}
			{picture.src ? (
				// biome-ignore lint/performance/noImgElement: game art comes from the game API at its final sizes
				// biome-ignore lint/a11y/noNoninteractiveElementInteractions: load and error are image events, not interactions
				<img
					alt=""
					className={cn(
						still
							? "moco-record-still absolute inset-0 size-full object-contain"
							: "moco-record-art size-[86%]",
						!still && (picture.wide ? "object-cover" : "object-contain")
					)}
					decoding="async"
					fetchPriority={lead ? "high" : undefined}
					height={256}
					loading={eager ? "eager" : "lazy"}
					onError={() => setFailed(true)}
					onLoad={() => setLoaded(true)}
					ref={(image) => {
						if (image?.complete && image.naturalWidth > 0) {
							setLoaded(true);
						}
					}}
					sizes={still ? sizes : undefined}
					src={picture.src}
					srcSet={picture.srcSet}
					width={256}
				/>
			) : null}
			{still ? (
				<span
					aria-hidden="true"
					className="moco-record-live pointer-events-none absolute inset-0"
					ref={live.hostRef}
				/>
			) : null}
		</span>
	);
}
