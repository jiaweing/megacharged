import type { VersionDiff } from "@mocodb/game-data/api";
import { connection } from "next/server";

import { serverUrl } from "@/lib/game-api";

const TIMEOUT_MS = 8000;

/**
 * The patch diff of one game version, from the read-only game API. Null when
 * the API does not know the version, undefined when the API did not answer.
 */
export async function getDiff(
	version: string
): Promise<VersionDiff | null | undefined> {
	await connection();
	try {
		const response = await fetch(
			`${serverUrl()}/api/diff/${encodeURIComponent(version)}`,
			{ cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) }
		);
		if (response.status === 404) {
			return null;
		}
		if (!response.ok) {
			return;
		}
		return ((await response.json()) as { diff: VersionDiff }).diff;
	} catch {
		// The API is down or slow; the page shows its offline state.
	}
}
