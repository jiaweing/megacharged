/**
 * The rules of tabs that slide with the finger, apart from the page: how far
 * they give way and where they come to rest. hooks/use-pager.ts applies them.
 */

/** Faster than this, in pixels per millisecond, the finger throws the tab. */
const THROW = 0.3;
/** Past the first and the last tab the content moves this part of the way. */
const GIVE = 0.25;

/** The step a move to the right (above 0) or to the left shows: -1 for the tab before, 1 for the next. */
export const stepOf = (moved: number): -1 | 0 | 1 => {
	if (moved === 0) {
		return 0;
	}
	return moved < 0 ? 1 : -1;
};

/** How far the content goes for a finger that moved `way`: all of it with a tab there, else a little. */
export const givenWay = (way: number, hasTab: boolean): number =>
	hasTab ? way : way * GIVE;

/**
 * The step to take when the content is let go `moved` pixels from its place,
 * moving right at `speed` pixels per millisecond: 0 springs back. Thrown, the
 * direction decides; else the tab that shows the most of itself.
 */
export function pageStep(
	moved: number,
	speed: number,
	width: number
): -1 | 0 | 1 {
	const step = stepOf(moved);
	if (Math.abs(speed) >= THROW) {
		return stepOf(speed) === step ? step : 0;
	}
	return Math.abs(moved) > width / 2 ? step : 0;
}
