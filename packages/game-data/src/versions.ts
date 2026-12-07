/**
 * Game versions compare by number, part by part ("1.10.0" is newer than
 * "1.9.0"), never as text and never by the time they were imported.
 */

export const compareVersions = (a: string, b: string): number => {
	const pa = a.split(".").map(Number);
	const pb = b.split(".").map(Number);
	for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
		const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
		if (diff !== 0) {
			return diff;
		}
	}
	return 0;
};

/** A copy of the versions, oldest first. */
export const oldestFirst = (versions: readonly string[]): string[] =>
	[...versions].sort(compareVersions);

/** The highest version below `version` in the list, if any. */
export function versionBefore(
	versions: readonly string[],
	version: string
): string | undefined {
	return oldestFirst(versions)
		.filter((other) => compareVersions(other, version) < 0)
		.at(-1);
}

/** The lowest version above `version` in the list, if any. */
export function versionAfter(
	versions: readonly string[],
	version: string
): string | undefined {
	return oldestFirst(versions).find(
		(other) => compareVersions(other, version) > 0
	);
}
