import { plainGameText } from "@mocodb/game-data/text";

import type { ExtractedData } from "./load";

/*
 * Story quest objectives without a TID of their own: the game words them with
 * the TID_QUEST_DESC_<QuestType> templates and picks a variant in code. The
 * import picks the first variant, in this order, whose key has an English
 * text and whose placeholders the row can fill.
 */

/** Variant suffixes, most specific first. */
const VARIANTS = [
	"_WITH_LEVEL_WITH_PROG",
	"_WITH_LEVEL_SINGLE",
	"_WITH_LEVEL",
	"_WITH_PROG",
	"_SINGLE",
	"",
] as const;

const PLACEHOLDER = /<[A-Z]+>/g;

export interface QuestDescInput {
	/** `QuestGearLevelReq`, for <GEARLEVEL>. */
	gearLevel?: number;
	/** `QuestTargetProgress`, for <PROG>. */
	progress?: number;
	/** `QuestType`. */
	questType?: number;
}

/** The text keys the import looks for, in order, for one QuestType. */
export const questDescKeys = (questType: number): string[] =>
	VARIANTS.map((variant) => `TID_QUEST_DESC_${questType}${variant}`);

/** A variant fits the count: _SINGLE for one, _WITH_PROG for more than one. */
const fitsCount = (key: string, progress: number): boolean =>
	(!key.includes("_SINGLE") || progress <= 1) &&
	(!key.includes("_WITH_PROG") || progress > 1);

/**
 * English objective text from TID_QUEST_DESC_<QuestType>, with <PROG> and
 * <GEARLEVEL> filled in from the row. Templates with other placeholders
 * (<LOC>, <GEAR>, <TARGET>, <LEVEL> and others) are skipped: the place and
 * gear names may be hidden records, and the rest has no column.
 */
export function questDescText(
	data: ExtractedData,
	input: QuestDescInput
): string | undefined {
	if (input.questType === undefined) {
		return;
	}
	const progress = input.progress ?? 1;
	const values: Record<string, number | undefined> = {
		"<GEARLEVEL>": input.gearLevel,
		"<PROG>": input.progress,
	};
	for (const key of questDescKeys(input.questType)) {
		const template = data.text(key);
		if (!(template && fitsCount(key, progress))) {
			continue;
		}
		const placeholders = template.match(PLACEHOLDER) ?? [];
		if (placeholders.some((placeholder) => values[placeholder] === undefined)) {
			continue;
		}
		return plainGameText(
			template.replace(PLACEHOLDER, (placeholder) =>
				String(values[placeholder])
			)
		);
	}
}
