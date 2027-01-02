import type { VersionDiff } from "@mocodb/game-data/api";
import { diffApiPath } from "@mocodb/game-data/compact";
import { connection } from "next/server";

import {
	apiFetchInit,
	apiOrigin,
	logApiFailure,
	readJson,
} from "@/lib/game-api";

/**
 * The patch diff of one game version, from the read-only game API. Null when
 * the API does not know the version, undefined when the API did not answer.
 */
export async function getDiff(
	version: string
): Promise<VersionDiff | null | undefined> {
	await connection();
	const path = diffApiPath(version);
	try {
		const response = await fetch(
			`${apiOrigin()}/api${path}`,
			apiFetchInit(path)
		);
		if (response.status === 404) {
			return null;
		}
		if (!response.ok) {
			logApiFailure(path, response);
			return;
		}
		return (await readJson<{ diff: VersionDiff }>(path, response)).diff;
	} catch (error) {
		// The API is down or slow; the page shows its offline state.
		logApiFailure(path, error);
	}
}
