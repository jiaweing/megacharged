import type { VersionDiff } from "@mocodb/game-data/api";
import { connection } from "next/server";

import { apiFetchInit, apiOrigin, logApiFailure } from "@/lib/game-api";

/**
 * The patch diff of one game version, from the read-only game API. Null when
 * the API does not know the version, undefined when the API did not answer.
 */
export async function getDiff(
	version: string
): Promise<VersionDiff | null | undefined> {
	await connection();
	const path = `/diff/${encodeURIComponent(version)}`;
	try {
		const response = await fetch(`${apiOrigin()}/api${path}`, apiFetchInit());
		if (response.status === 404) {
			return null;
		}
		if (!response.ok) {
			logApiFailure(path, response);
			return;
		}
		return ((await response.json()) as { diff: VersionDiff }).diff;
	} catch (error) {
		// The API is down or slow; the page shows its offline state.
		logApiFailure(path, error);
	}
}
