import { KIND_INFO } from "@mocodb/game-data/kinds";
import { cardStat, leadStat } from "@mocodb/game-data/stats/registry";
import { cn } from "@mocodb/ui/lib/utils";

import type { RecordItem } from "./record-art";

/** A plural label that drops its last "s" after a 1 ("steps", not "bonus"). */
const PLURAL_S = /[^su]s$/;

/**
 * The label after a card's number, lower case and singular after a 1:
 * "1 step", "12 steps", "1 hit point".
 */
export function countLabel(value: string, label: string): string {
	const lower = label.toLowerCase();
	return value === "1" && PLURAL_S.test(lower) ? lower.slice(0, -1) : lower;
}

/**
 * Name, variant and lead stat of a record, in the type of the database
 * cards (EntityCard in components/game/bits.tsx), shared by the row and the
 * grid card.
 */
export function RecordText({
	className,
	record,
	showKind = false,
	statSource,
}: {
	className?: string;
	record: RecordItem;
	/** Put the kind above the name, for lists that mix kinds. */
	showKind?: boolean;
	/** The stat the list leads with; the record's own first stat without it. */
	statSource?: string;
}) {
	const lead = statSource
		? cardStat(record.kind, record.stats, statSource)
		: leadStat(record.kind, record.stats);
	const shown = lead?.shown;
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
				<span className="moco-record-variant mt-1 block w-fit max-w-full truncate rounded-md bg-moco-chaos/15 px-1.5 py-0.5 font-bold text-heading-accent text-xs">
					{record.variant}
				</span>
			) : null}
			{shown ? (
				<span className="moco-record-stat mt-0.5 block font-semibold text-muted-foreground text-sm leading-snug">
					{lead?.rule.wholeItem ? (
						/* "Unlocks around level 20", not "Level 20 unlocks around". */
						<>
							{shown.label}{" "}
							<span className="font-black font-heading text-heading-accent">
								{shown.value.toLowerCase()}
							</span>
						</>
					) : (
						<>
							<span className="font-black font-heading text-heading-accent">
								{shown.value}
							</span>{" "}
							{countLabel(shown.value, shown.label)}
						</>
					)}
				</span>
			) : null}
		</span>
	);
}
