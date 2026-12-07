import type { StatValue } from "./rule";

/**
 * Tests a rule's `shows` uses to leave out values that say nothing to a
 * player. Each rule's reason names the values its test hides.
 */

/**
 * The game data writes "never" and "no limit" as a run of nines from three
 * digits up: a spawn that does not come back on a timer (999, 9999), a
 * cooldown that never runs out (99999, 999999), a health pool no hunter can
 * empty (99999 up to 99999999), a level no hunter reaches (999).
 */
const ALL_NINES = /^9{3,}$/;

/**
 * True for a real value, false for one of the game's all-nines sentinels.
 * Checked per column against the 14.4.0 tables: no real value of a guarded
 * column is all nines.
 */
export const notSentinel = (value: StatValue): boolean =>
	!(typeof value === "number" && ALL_NINES.test(String(value)));

/** True for a number above `limit`. */
export const above =
	(limit: number) =>
	(value: StatValue): boolean =>
		typeof value === "number" && value > limit;

/** True for text the importer took from the game's texts, false for a raw code. */
export const isText = (value: StatValue): boolean =>
	typeof value === "string" && value !== "";
