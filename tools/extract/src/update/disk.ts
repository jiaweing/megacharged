import { existsSync, statfsSync } from "node:fs";
import { dirname } from "node:path";

import { UpdateFailure } from "./outcome";

export const GB = 1024 ** 3;

/** Free bytes for this user on the disk that holds `path` (or its nearest existing parent). */
export function freeBytes(path: string): number {
	let at = path;
	while (!existsSync(at) && dirname(at) !== at) {
		at = dirname(at);
	}
	const stats = statfsSync(at);
	return stats.bavail * stats.bsize;
}

const gb = (bytes: number): string => (bytes / GB).toFixed(1);

/** Throws a clear error when the work folder's disk has less than `needed` bytes free. */
export function checkFreeDisk(
	path: string,
	needed: number,
	free: (path: string) => number = freeBytes
): void {
	const available = free(path);
	if (available < needed) {
		throw new UpdateFailure(
			"failed",
			`only ${gb(available)} GB free for ${path}; the run needs ${gb(needed)} GB (MOCODB_UPDATE_MIN_FREE_GB)`
		);
	}
}
