"use client";

import { cn } from "@mocodb/ui/lib/utils";

import type { RecordCardProps } from "./record-art";
import { RecordMedia } from "./record-media";
import { RecordText } from "./record-text";
import { useRecordLive } from "./use-record-live";

/**
 * Width the grid card's picture takes, for the still's `sizes`: the panel
 * grid's cards are about 10 to 14rem wide (records.css --record-card-min).
 */
const CARD_PICTURE = "(min-width: 768px) 14rem, 46vw";

/**
 * A record as a grid card: a large square picture (3D still, live on hover,
 * focus or in view; else its 2D art) over its name, variant and lead stat.
 * A button: picking it calls `onSelect`; it has no link and fetches nothing.
 */
export function RecordCard({
	className,
	glyph,
	onSelect,
	record,
	selected,
	showKind,
	sizes = CARD_PICTURE,
}: RecordCardProps & {
	/** `sizes` of the still when the grid is laid out differently. */
	sizes?: string;
}) {
	const { button, live } = useRecordLive({ onSelect, record, selected });
	return (
		<button
			{...button}
			className={cn(
				"moco-record-card group flex h-full w-full flex-col gap-3 rounded-2xl bg-card p-2.5 text-left text-card-foreground shadow-[0_3px_0_var(--surface-lip)] outline-none transition-[translate,box-shadow] duration-100 hover:-translate-y-0.5 hover:shadow-[0_5px_0_var(--surface-lip)] focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-0.5 active:shadow-[0_2px_0_var(--surface-lip)] data-selected:ring-3 data-selected:ring-ring/60 motion-reduce:transition-none",
				className
			)}
		>
			<RecordMedia
				className="w-full rounded-xl"
				glyph={glyph}
				live={live}
				record={record}
				sizes={sizes}
			/>
			<RecordText
				className="w-full px-1.5 pb-1"
				record={record}
				showKind={showKind}
			/>
		</button>
	);
}
