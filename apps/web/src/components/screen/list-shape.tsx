"use client";

import type { EntityKind } from "@mocodb/game-data/kinds";
import { cn } from "@mocodb/ui/lib/utils";

import { LoadingShape, ShapeBox } from "@/components/loading-shape";
import {
	RECORD_GRID,
	RECORD_SURFACE,
	type RecordItem,
} from "@/components/records/record-art";
import { RecordText } from "@/components/records/record-text";
import { fillerName, fillerStats, KIND_LOOK } from "@/lib/screen/filler";

/** Cards of a list that fill the screen under its controls. */
const CARDS = 12;

/** Cards for a list on its way: as many as it has, up to a screen of them. */
export function ListShape({
	count = CARDS,
	gridClassName,
	kind,
	label,
}: {
	count?: number;
	gridClassName: string;
	kind: EntityKind;
	label: string;
}) {
	const { numbers, tag } = KIND_LOOK[kind];
	const cards = Array.from({ length: Math.min(count, CARDS) }, (_, index) => ({
		key: `${kind}-${index}`,
		kind,
		name: fillerName(kind, index),
		slug: `${index}`,
		stats: numbers > 0 ? fillerStats(kind) : [],
		variant: tag ? "Stand in" : undefined,
	}));
	return (
		<LoadingShape label={label}>
			<ul
				className={cn(RECORD_GRID, "gap-2", gridClassName)}
				data-layout="grid"
			>
				{cards.map((card) => (
					<li key={card.key}>
						<div
							className={cn(
								RECORD_SURFACE,
								"moco-record-card flex h-full w-full flex-col gap-3"
							)}
						>
							<span className="flex aspect-square w-full shrink-0 items-center justify-center rounded-xl bg-moco-night">
								<ShapeBox className="size-[60%] rounded-xl" />
							</span>
							<RecordText
								className="w-full px-1.5 pb-1"
								record={card as RecordItem}
							/>
						</div>
					</li>
				))}
			</ul>
		</LoadingShape>
	);
}
