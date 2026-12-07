/**
 * Work that pauses: a generator that `yield`s between small steps and
 * returns its result. The map runs its name placement this way
 * (components/map/use-sliced.ts), a few milliseconds per task, so a big pass
 * on a phone never holds a frame; tests and the server run it in one go.
 */
export type Steps<T> = Generator<void, T>;

/** Runs every step at once and returns the result. */
export function runToEnd<T>(steps: Steps<T>): T {
	for (;;) {
		const next = steps.next();
		if (next.done) {
			return next.value;
		}
	}
}

/**
 * Runs steps until the result is there or `budgetMs` has gone by. Returns the
 * result, or undefined when there are steps left for the next slice.
 */
export function runSlice<T>(
	steps: Steps<T>,
	budgetMs: number,
	now: () => number
): { done: true; value: T } | { done: false } {
	const end = now() + budgetMs;
	for (;;) {
		const next = steps.next();
		if (next.done) {
			return { done: true, value: next.value };
		}
		if (now() >= end) {
			return { done: false };
		}
	}
}
