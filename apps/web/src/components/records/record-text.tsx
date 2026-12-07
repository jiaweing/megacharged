import { KIND_INFO } from "@mocodb/game-data/kinds";
import { cn } from "@mocodb/ui/lib/utils";

import { leadStat, showStat } from "@/lib/kind-style";

import type { RecordItem } from "./record-art";

/**
 * Name, variant and lead stat of a record, in the type of the database
 * cards (EntityCard in components/game/bits.tsx), shared by the row and the
 * grid card.
 */
export function RecordText({
	className,
	record,
	showKind = false,
}: {
	className?: string;
	record: RecordItem;
	/** Put the kind above the name, for lists that mix kinds. */
	showKind?: boolean;
}) {
	const lead = leadStat(record.stats);
	const shown = lead ? showStat(lead) : undefined;
	return (
		<span className={cn("moco-record-text block min-w-0", className)}>
			{showKind ? (
				<span className="block font-black font-heading text-[0.7rem] text-muted-foreground uppercase tracking-wider">
					{KIND_INFO[record.kind].label}
				</span>
			) : null}
			<span className="moco-record-name line-clamp-2 break-words font-black font-heading text-heading text-lg uppercase leading-tight tracking-tight">
				{record.name}
			</span>
			{record.variant ? (
				<span className="moco-record-variant mt-1 block w-fit max-w-full truncate rounded-md bg-moco-purple/12 px-1.5 py-0.5 font-bold text-heading-accent text-xs">
					{record.variant}
				</span>
			) : null}
			{shown ? (
				<span className="moco-record-stat mt-0.5 block truncate font-semibold text-muted-foreground text-sm">
					{shown.label}{" "}
					<span className="font-black font-heading text-heading-accent">
						{shown.value}
					</span>
				</span>
			) : null}
		</span>
	);
}
