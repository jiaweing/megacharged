/**
 * Keeps what a slow read gave, in this process's memory, for what every page
 * render asks again. An answer older than `ttlMs` is still handed out while a
 * new one is made, so one visitor after a quiet spell does not wait for it;
 * past `staleMs` it is waited for. Only an answer that `isGood` is kept. The
 * old one outlives a read that failed (undefined: the API is down) but not one
 * that says the record is gone (null). Renders that ask at the same moment
 * share one read. Server only.
 */
export function kept<T>(
	read: (key: string) => Promise<T>,
	{
		isGood,
		max,
		now = Date.now,
		staleMs,
		ttlMs,
	}: {
		isGood: (value: T) => boolean;
		/** Answers kept at most; the one asked for longest ago leaves first. */
		max: number;
		now?: () => number;
		staleMs: number;
		ttlMs: number;
	}
): (key: string) => Promise<T> {
	const answers = new Map<string, { at: number; value: T }>();
	const reading = new Map<string, Promise<T>>();

	const refresh = (key: string): Promise<T> => {
		const running = reading.get(key);
		if (running) {
			return running;
		}
		const fresh = read(key)
			.then((value) => {
				if (isGood(value)) {
					answers.delete(key);
					answers.set(key, { at: now(), value });
					const [oldest] = answers.keys();
					if (answers.size > max && oldest !== undefined) {
						answers.delete(oldest);
					}
				} else if (value === null) {
					answers.delete(key);
				}
				return value;
			})
			.finally(() => reading.delete(key));
		reading.set(key, fresh);
		return fresh;
	};

	return (key) => {
		const known = answers.get(key);
		if (!known || now() - known.at >= staleMs) {
			return refresh(key);
		}
		// Asked for just now: the last to leave.
		answers.delete(key);
		answers.set(key, known);
		if (now() - known.at >= ttlMs) {
			refresh(key).catch(() => {
				// The old answer stands until the next ask.
			});
		}
		return Promise.resolve(known.value);
	};
}
