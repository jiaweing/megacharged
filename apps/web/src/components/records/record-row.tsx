"use client";

import { cn } from "@mocodb/ui/lib/utils";

import type { RecordCardProps } from "./record-art";
import { RecordMedia } from "./record-media";
import { RecordText } from "./record-text";
import { useRecordLive } from "./use-record-live";

/** Width of the row's picture, for the still's `sizes`. */
const ROW_PICTURE = "64px";

/**
 * A record as one row: square picture (3D still, live on hover, focus or in
 * view; else its 2D art), name, variant and lead stat. A button: picking it
 * calls `onSelect`; it has no link and fetches nothing.
 */
export function RecordRow({
	className,
	glyph,
	onSelect,
	record,
	selected,
	showKind,
}: RecordCardProps) {
	const { button, live } = useRecordLive({ onSelect, record, selected });
	return (
		<button
			{...button}
			className={cn(
				"moco-record-row group flex w-full items-center gap-3 rounded-2xl bg-card p-2.5 pr-4 text-left text-card-foreground shadow-[0_3px_0_var(--surface-lip)] outline-none transition-[translate,box-shadow] duration-100 hover:-translate-y-0.5 hover:shadow-[0_5px_0_var(--surface-lip)] focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-0.5 active:shadow-[0_2px_0_var(--surface-lip)] data-selected:ring-3 data-selected:ring-ring/60 motion-reduce:transition-none",
				className
			)}
		>
			<RecordMedia
				className="size-16 rounded-xl"
				glyph={glyph}
				live={live}
				record={record}
				sizes={ROW_PICTURE}
			/>
			<RecordText className="flex-1" record={record} showKind={showKind} />
		</button>
	);
}
