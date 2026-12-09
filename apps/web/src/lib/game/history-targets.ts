import {
	isTarget,
	parseTargetIdentity,
	type TargetMeasure,
	targetLabel,
	targetValue,
} from "@mocodb/game-data/targets";

/**
 * The version history's words for a record's score and time goals
 * (`data.targets`). The field diff matches goals by measure and goal number
 * (`data.targets[score:3].value`), so a change reads "Score goal 3" with its
 * values as the Targets section shows them: points for a score, m:ss for a
 * time.
 */

/** The name of the `data` list that holds the goals. */
export const TARGET_LIST = "targets";

/** The field of a goal that holds its number. */
const VALUE_FIELD = "value";

/** "Score goal 3" for the item id "score:3"; undefined for any other id. */
export function targetItemWords(id: string): string | undefined {
	const found = parseTargetIdentity(id);
	return found ? targetLabel({ ...found, source: "", value: 0 }) : undefined;
}

/**
 * The measure a field of a goal is formatted as: only the number field of an
 * item with a goal id, so "Time goal 1, weapon" stays plain text.
 */
export function targetFieldMeasure(
	itemId: string | undefined,
	field: string
): TargetMeasure | undefined {
	if (field !== VALUE_FIELD || itemId === undefined) {
		return;
	}
	return parseTargetIdentity(itemId)?.measure;
}

/** A goal's number as the page shows it: "950 points", "1:10". */
export const targetNumberText = (
	value: number,
	measure: TargetMeasure
): string => targetValue({ goal: 1, measure, source: "", value });

/** One whole goal, added or removed: its value as the page shows it. */
export function targetText(value: unknown): string | undefined {
	return isTarget(value) ? targetValue(value) : undefined;
}

/** A whole list of goals: each value, or "7 goals" when the list is long. */
export function targetListText(
	values: readonly unknown[],
	shortList: number
): string | undefined {
	if (values.length === 0 || !values.every(isTarget)) {
		return;
	}
	if (values.length > shortList) {
		return `${values.length} goals`;
	}
	return values.map((value) => targetValue(value)).join(", ");
}
