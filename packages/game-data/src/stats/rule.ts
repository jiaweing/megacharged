import type { Stat } from "../entity";
import type { EntityKind } from "../kinds";

/** One value of a stat as the game data has it. */
export type StatValue = Stat["value"];

/** Where on a record a stat sits. */
export type StatPlace = "record" | "variant" | "level" | "marker";

interface RuleBase {
	/** Record types this rule covers; a column can be kept for one and dropped for another. */
	kinds: readonly EntityKind[];
	/**
	 * Why the column is kept or dropped, from the values across the records and
	 * the game's own texts. Shown in the stat table of the rebuild note.
	 */
	reason: string;
	/** Source table and column, the `source` of a Stat: "battle_scenes.TimeInSeconds". */
	source: string;
}

/** A column players understand and use, with its plain label and how it reads. */
export interface KeptRule extends RuleBase {
	/** Turns a stored value into the words on the page, unit included. */
	format: (value: StatValue) => string;
	/**
	 * Set when the value already lives in the record's data (an area's world)
	 * and pages show it from there: the importer never stores it as a stat.
	 */
	fromData?: true;
	/** One short line for players when the label alone does not say enough. */
	hint?: string;
	keep: true;
	/** Plain label in sentence case; never made from the column name. */
	label: string;
	/** Values that say nothing to a player (a sentinel, "level 1 required") are not stored. */
	shows?: (value: StatValue) => boolean;
	/** Label of the shelf sort that puts the biggest value first, when that sort helps. */
	sortLabel?: string;
	/** Unit in words for the stat table: "seconds", "percent", "hunters". */
	unit: string;
	/**
	 * The game text a number stands for: the importer stores the English text of
	 * this TID (for example TID_OBD_DIFFICULTY_3, "Hard") instead of the number.
	 */
	valueTid?: (value: number) => string;
	/**
	 * Set when the column is a fact of the whole item (the level it unlocks
	 * around), not of one of its levels: the importer reads it from the item's
	 * own row only and the levels table never has a column for it.
	 */
	wholeItem?: true;
}

/** A column that is never stored or shown as a stat. */
export interface DroppedRule extends RuleBase {
	keep: false;
}

export type StatRule = KeptRule | DroppedRule;

type KeptInput = Omit<KeptRule, "keep" | "kinds" | "source">;

/** A kept column of `source` for the given record types. */
export const kept = (
	source: string,
	kinds: readonly EntityKind[],
	rule: KeptInput
): KeptRule => ({ ...rule, keep: true, kinds, source });

/** A dropped column of `source` for the given record types. */
export const dropped = (
	source: string,
	kinds: readonly EntityKind[],
	reason: string
): DroppedRule => ({ keep: false, kinds, reason, source });
