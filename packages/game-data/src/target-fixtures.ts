import type { Target } from "./targets";

/**
 * Made-up score and time goals in the shape the importer writes them, for
 * the tests of every package that shows or stores targets. Test code only:
 * no production module imports this file (the same rule as
 * `@mocodb/db/testing`).
 */

/** Score goal `goal` of `value` points, as battle_scenes.ScoreTreshold<goal> holds it. */
export const scoreTarget = (goal: number, value: number): Target => ({
	goal,
	measure: "score",
	source: `battle_scenes.ScoreTreshold${goal}`,
	value,
});

/** Time goal `goal` of `value` seconds from achievements.TargetTime, for one weapon when given. */
export const timeTarget = (
	goal: number,
	value: number,
	weapon?: string
): Target => ({
	goal,
	measure: "time",
	source: "achievements.TargetTime",
	value,
	...(weapon ? { weapon } : {}),
});
