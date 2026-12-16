import { KIND_INFO } from "@mocodb/game-data/kinds";
import {
	cardStat,
	leadStat,
	showStats,
} from "@mocodb/game-data/stats/registry";
import { cn } from "@mocodb/ui/lib/utils";

import { skinLabel, skinNameParts } from "@/lib/skin-name";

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

/** How many facts a text tile lists. */
const TILE_FACTS = 3;

/** Kinds the game names "<line> – <finish>", as weapon skins. */
const LINE_NAMED: ReadonlySet<string> = new Set([
	"outfit",
	"ride",
	"weaponSkin",
]);

/**
 * The name and the label under it. A weapon skin, outfit or ride shows its
 * line as the name and its finish (and "Golden") as the label
 * (lib/skin-name.ts).
 */
function cardName(record: RecordItem): { name: string; variant?: string } {
	if (!LINE_NAMED.has(record.kind)) {
		return { name: record.name, variant: record.variant };
	}
	const parts = skinNameParts(record.name);
	const variant = [skinLabel(parts), record.variant]
		.filter((word): word is string => Boolean(word))
		.join(", ");
	return { name: parts.line, variant: variant || undefined };
}

/**
 * Name, variant and lead stat of a record, in the type of the database
 * cards (EntityCard in components/game/bits.tsx), shared by the row and the
 * grid card.
 */
export function RecordText({
	className,
	facts = false,
	record,
	showKind = false,
	statSource,
}: {
	className?: string;
	/**
	 * A text tile, for a record without any picture: its kind over the name
	 * and its first few facts, each "12 steps" or "XP level needed 1".
	 */
	facts?: boolean;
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
	const { name, variant } = cardName(record);
	if (facts) {
		return (
			<span
				className={cn("moco-record-text block min-w-0", className)}
				data-tile="text"
			>
				<span className="block font-black font-heading text-[0.7rem] text-heading-accent uppercase tracking-wider">
					{KIND_INFO[record.kind].label}
				</span>
				<span className="moco-record-name line-clamp-3 break-words font-black font-heading text-heading text-lg uppercase leading-tight tracking-tight">
					{name}
				</span>
				{variant ? (
					<span className="moco-record-variant mt-1 block w-fit max-w-full truncate rounded-md bg-moco-chaos/15 px-1.5 py-0.5 font-bold text-heading-accent text-xs">
						{variant}
					</span>
				) : null}
				{showStats(record.kind, record.stats)
					.slice(0, TILE_FACTS)
					.map((stat) => (
						<span
							className="moco-record-stat mt-0.5 block font-semibold text-muted-foreground text-sm leading-snug"
							key={stat.source}
						>
							{PLURAL_S.test(stat.label.toLowerCase()) ? (
								/* A count reads "12 steps", "1 step". */
								<>
									<span className="font-black font-heading text-heading-accent">
										{stat.value}
									</span>{" "}
									{countLabel(stat.value, stat.label)}
								</>
							) : (
								<>
									{stat.label}{" "}
									<span className="font-black font-heading text-heading-accent">
										{stat.value}
									</span>
								</>
							)}
						</span>
					))}
			</span>
		);
	}
	return (
		<span className={cn("moco-record-text block min-w-0", className)}>
			{showKind ? (
				<span className="block font-black font-heading text-[0.7rem] text-muted-foreground uppercase tracking-wider">
					{KIND_INFO[record.kind].label}
				</span>
			) : null}
			<span className="moco-record-name line-clamp-2 break-words font-black font-heading text-heading text-lg uppercase leading-tight tracking-tight">
				{name}
			</span>
			{variant ? (
				<span className="moco-record-variant mt-1 block w-fit max-w-full truncate rounded-md bg-moco-chaos/15 px-1.5 py-0.5 font-bold text-heading-accent text-xs">
					{variant}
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
