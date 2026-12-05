import { compareVersions } from "@mocodb/db/game-queries";
import { UPDATE_STATE_KEY } from "@mocodb/db/status-queries";
import type { UpdateResult, UpdateStateRecord } from "@mocodb/game-data/update";

/**
 * State transitions of the update job, as pure functions over the one state
 * record. The commands load the record, apply these and save it.
 */

/** How many reported events are remembered (oldest dropped first). */
const MAX_NOTIFIED = 50;

/** True when the store version is newer than the live one (or none is live). */
export const isNewer = (
	storeVersion: string,
	liveVersion: string | undefined
): boolean =>
	liveVersion === undefined || compareVersions(storeVersion, liveVersion) > 0;

export const emptyState = (): UpdateStateRecord => ({
	fetches: [],
	key: UPDATE_STATE_KEY,
	notified: [],
});

/**
 * Whether an event is reported for the first time for a version, so a
 * schedule does not report the same thing every run.
 */
export function notice(
	state: UpdateStateRecord,
	event: string,
	version: string | undefined
): { notify: boolean; state: UpdateStateRecord } {
	const key = `${event}:${version ?? "unknown"}`;
	if (state.notified.includes(key)) {
		return { notify: false, state };
	}
	return {
		notify: true,
		state: {
			...state,
			notified: [...state.notified, key].slice(-MAX_NOTIFIED),
		},
	};
}

/**
 * After a successful store check: remembers when and what it saw, and waits
 * for the store version when it is newer than the live one.
 */
export function afterCheck(
	state: UpdateStateRecord,
	storeVersion: string,
	liveVersion: string | undefined,
	now: Date
): UpdateStateRecord {
	return {
		...state,
		checkedAt: now,
		storeVersion,
		waitingFor: isNewer(storeVersion, liveVersion) ? storeVersion : undefined,
	};
}

/** After a version went live: nothing older or equal is waited for any more. */
export function afterImport(
	state: UpdateStateRecord,
	gameVersion: string
): UpdateStateRecord {
	const done =
		state.waitingFor !== undefined &&
		compareVersions(state.waitingFor, gameVersion) <= 0;
	return { ...state, waitingFor: done ? undefined : state.waitingFor };
}

/** Records how a run ended. */
export const afterRun = (
	state: UpdateStateRecord,
	result: UpdateResult,
	now: Date
): UpdateStateRecord => ({ ...state, lastResult: result, lastRunAt: now });
