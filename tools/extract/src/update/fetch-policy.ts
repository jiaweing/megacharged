import type { FetchAttempt, UpdateStateRecord } from "@mocodb/game-data/update";

import type { DownloadResult } from "./download";
import type { FetchOutcome } from "./sources";

/**
 * The limits of the fetch step, kept in the state record per store version:
 * one download per version (a success or a hard failure ends it), at most
 * two retries per run with minutes of backoff, and the version is given up
 * after three failed runs. Then the job waits for a file put in the inbox.
 * A mirror that still offers an older version is a failed attempt that is
 * not counted: the next run tries again.
 */

/** Waits before each retry; one entry per retry. */
export const BACKOFF_MS = [2 * 60 * 1000, 5 * 60 * 1000] as const;
export const MAX_RETRIES = BACKOFF_MS.length;
export const MAX_FAILED_RUNS = 3;
/** Store versions whose attempts are remembered. */
const KEPT_VERSIONS = 10;

/** A download or a whole fetch source run, as recordAttempt counts it. */
export type AttemptOutcome = DownloadResult | FetchOutcome;

export type FetchDecision = "download" | "downloaded" | "gave-up";

export const attemptFor = (
	state: UpdateStateRecord,
	version: string
): FetchAttempt | undefined =>
	state.fetches.find((attempt) => attempt.version === version);

/** Whether this run may download the store version. */
export function fetchDecision(
	state: UpdateStateRecord,
	version: string
): FetchDecision {
	const attempt = attemptFor(state, version);
	if (attempt?.result === "downloaded") {
		return "downloaded";
	}
	return attempt?.result === "gave-up" ? "gave-up" : "download";
}

/**
 * Runs one download with at most MAX_RETRIES retries after soft failures,
 * waiting BACKOFF_MS between tries. A hard failure is never retried.
 */
export async function downloadWithRetries(
	tryOnce: () => Promise<DownloadResult>,
	sleep: (ms: number) => Promise<void>
): Promise<DownloadResult> {
	let result = await tryOnce();
	for (const wait of BACKOFF_MS) {
		if (result.ok || result.hard) {
			return result;
		}
		// biome-ignore lint/performance/noAwaitInLoops: retries wait their backoff one after the other
		await sleep(wait);
		result = await tryOnce();
	}
	return result;
}

/** The state after one run's download of a store version. */
export function recordAttempt(
	state: UpdateStateRecord,
	version: string,
	outcome: AttemptOutcome,
	now: Date
): UpdateStateRecord {
	const failedBefore = attemptFor(state, version)?.failedRuns ?? 0;
	let attempt: FetchAttempt;
	if (outcome.ok) {
		attempt = {
			failedRuns: failedBefore,
			lastAttemptAt: now,
			result: "downloaded",
			version,
		};
	} else if ("mirrorBehind" in outcome && outcome.mirrorBehind) {
		attempt = {
			error: outcome.error,
			failedRuns: failedBefore,
			lastAttemptAt: now,
			result: "failed",
			version,
		};
	} else {
		const failedRuns = failedBefore + 1;
		attempt = {
			error: outcome.error,
			failedRuns,
			lastAttemptAt: now,
			result:
				outcome.hard || failedRuns >= MAX_FAILED_RUNS ? "gave-up" : "failed",
			version,
		};
	}
	return {
		...state,
		fetches: [
			...state.fetches.filter((item) => item.version !== version),
			attempt,
		].slice(-KEPT_VERSIONS),
	};
}
