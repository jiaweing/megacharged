/**
 * The rules of a pulled drawer, apart from the page: where it comes to rest
 * when the finger lets go, and what a touch that starts inside it is for.
 * hooks/use-drawer-pull.ts applies them.
 */

/** The finger's speed is that of its last moves, this far back. */
const SPEED_MS = 100;

/**
 * How fast a finger is when it lets go at `now`, in pixels per millisecond,
 * from the places it went through, oldest first. One that rested first is still.
 */
export function speedOf(
	moves: readonly { at: number; time: number }[],
	now: number
): number {
	const recent = moves.filter(({ time }) => now - time <= SPEED_MS);
	const [first] = recent;
	const last = recent.at(-1);
	return first && last && last.time > first.time
		? (last.at - first.at) / (last.time - first.time)
		: 0;
}

/** Less movement than this is a tap, not a pull. */
export const TAP_PX = 6;
/** Where `restingAt` says the drawer closes. */
export const CLOSED = -1;

/** Faster than this, in pixels per millisecond, the finger throws the drawer. */
const THROW = 0.45;
/** Let go this far under its lowest height, the drawer closes. */
const CLOSE_PX = 56;
/** Thrown down, it only needs to be this far under it. */
const CLOSE_THROWN_PX = 12;

/**
 * Which of its heights (lowest first) a drawer rests at when it is let go at
 * height `at`, moving up at `speed` pixels per millisecond; CLOSED when it
 * goes away. Thrown, it goes one height on; else to the nearest.
 */
export function restingAt(
	at: number,
	speed: number,
	heights: readonly number[]
): number {
	const under = (heights[0] ?? 0) - at;
	if (speed >= THROW) {
		const next = heights.findIndex((height) => height > at);
		return next < 0 ? heights.length - 1 : next;
	}
	if (speed <= -THROW) {
		const next = heights.findLastIndex((height) => height < at);
		if (next >= 0) {
			return next;
		}
		return under >= CLOSE_THROWN_PX ? CLOSED : 0;
	}
	if (under >= CLOSE_PX) {
		return CLOSED;
	}
	let nearest = 0;
	heights.forEach((height, index) => {
		if (Math.abs(height - at) < Math.abs((heights[nearest] ?? 0) - at)) {
			nearest = index;
		}
	});
	return nearest;
}

export interface TouchStart {
	/** The drawer is at its greatest height. */
	full: boolean;
	/** How far the list under the finger is scrolled; undefined with no list there. */
	scrolled?: number;
}

/**
 * Does a touch that first moves by `dx` and `dy` pull the drawer? Else it is
 * the page's: a list scrolls, a row of pills slides. A list scrolls at full
 * height and from its middle; at its top, a pull down takes the drawer.
 */
export function pullsDrawer(
	dx: number,
	dy: number,
	{ full, scrolled }: TouchStart
): boolean {
	if (Math.abs(dx) > Math.abs(dy)) {
		return false;
	}
	if (scrolled === undefined) {
		return true;
	}
	return scrolled <= 0 && (dy > 0 || !full);
}

/** A flick this long sideways is a step to the next thing. */
const SWIPE_PX = 70;
/** Slower than this it is a finger that rests, not a flick. */
const SWIPE_MS = 700;

/** The step a finished touch asks for: 1 for the next, -1 for the one before, 0 for none. */
export function swipeStep(dx: number, dy: number, ms: number): -1 | 0 | 1 {
	if (
		ms > SWIPE_MS ||
		Math.abs(dx) < SWIPE_PX ||
		Math.abs(dx) < 2 * Math.abs(dy)
	) {
		return 0;
	}
	return dx < 0 ? 1 : -1;
}
