/**
 * Next.js keeps a fetched answer only when its own record of it is 2 MB at
 * most. That record holds the body as base64, four characters for every three
 * bytes, beside the headers and the address, so the largest body it keeps is
 * a little over 1.55 million bytes. It encodes a bigger one all the same,
 * then drops it with "Failed to set Next.js data cache".
 */
const MAX_BYTES = 1_550_000;
/** More big answers than the game has places. */
const MAX_PATHS = 500;

/**
 * Remembers which paths last gave an answer too big to keep, so the next read
 * does not offer it to the cache. A path that gives a smaller one is forgotten.
 */
export function cacheLimit({
	maxBytes = MAX_BYTES,
	maxPaths = MAX_PATHS,
}: {
	maxBytes?: number;
	maxPaths?: number;
} = {}) {
	const tooBig = new Set<string>();
	return {
		isTooBig: (path: string): boolean => tooBig.has(path),
		note: (path: string, bytes: number): void => {
			tooBig.delete(path);
			if (bytes <= maxBytes) {
				return;
			}
			tooBig.add(path);
			const [oldest] = tooBig;
			if (tooBig.size > maxPaths && oldest !== undefined) {
				tooBig.delete(oldest);
			}
		},
	};
}
