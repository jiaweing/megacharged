"use client";

import { cn } from "@mocodb/ui/lib/utils";

import {
	RECORD_SURFACE,
	type RecordCardProps,
	recordPicture,
} from "./record-art";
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
	eager,
	glyph,
	lead,
	onSelect,
	record,
	selected,
	showKind,
	statSource,
}: RecordCardProps) {
	const { button, live } = useRecordLive({ onSelect, record, selected });
	// A record without any art is a text row: no picture slot.
	const text = recordPicture(record).kind === "text";
	return (
		<button
			{...button}
			className={cn(
				RECORD_SURFACE,
				"moco-record-row flex w-full items-center gap-3 pr-4",
				className
			)}
		>
			{text ? null : (
				<RecordMedia
					className="size-16 rounded-xl"
					eager={eager}
					glyph={glyph}
					lead={lead}
					live={live}
					record={record}
					sizes={ROW_PICTURE}
				/>
			)}
			<RecordText
				className={cn("flex-1", text && "py-1.5 pl-1.5")}
				facts={text}
				record={record}
				showKind={showKind}
				statSource={statSource}
			/>
		</button>
	);
}
