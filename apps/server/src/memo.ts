/**
 * Remembers the answer of `load` for `ttlMs`, shared by every caller in
 * this process; concurrent callers share one load. A failed load is not
 * remembered.
 */
export function memoize<T>(
	load: () => Promise<T>,
	ttlMs: number,
	now: () => number = Date.now
): () => Promise<T> {
	let cached: { at: number; value: Promise<T> } | undefined;
	return () => {
		const at = now();
		if (cached && at - cached.at < ttlMs) {
			return cached.value;
		}
		const entry = { at, value: load() };
		cached = entry;
		entry.value.catch(() => {
			if (cached === entry) {
				cached = undefined;
			}
		});
		return entry.value;
	};
}
