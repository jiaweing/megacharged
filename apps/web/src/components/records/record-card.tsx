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
	eager,
	glyph,
	lead,
	onSelect,
	record,
	selected,
	showKind,
	sizes = CARD_PICTURE,
	statSource,
}: RecordCardProps & {
	/** `sizes` of the still when the grid is laid out differently. */
	sizes?: string;
}) {
	const { button, live } = useRecordLive({ onSelect, record, selected });
	// A record without any art is a text tile: no picture slot.
	const text = recordPicture(record).kind === "text";
	return (
		<button
			{...button}
			className={cn(
				RECORD_SURFACE,
				"moco-record-card flex h-full w-full flex-col gap-3",
				text && "justify-end bg-moco-chaos/10 p-4",
				className
			)}
		>
			{text ? (
				<RecordText className="w-full" facts record={record} />
			) : (
				<>
					<RecordMedia
						className="w-full rounded-xl"
						eager={eager}
						glyph={glyph}
						lead={lead}
						live={live}
						record={record}
						sizes={sizes}
					/>
					<RecordText
						className="w-full px-1.5 pb-1"
						record={record}
						showKind={showKind}
						statSource={statSource}
					/>
				</>
			)}
		</button>
	);
}
