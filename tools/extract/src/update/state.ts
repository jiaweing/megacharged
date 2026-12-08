import { UPDATE_STATE_KEY } from "@mocodb/db/status-queries";
import type { UpdateResult, UpdateStateRecord } from "@mocodb/game-data/update";
import { compareVersions } from "@mocodb/game-data/versions";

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
	bundles: [],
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

/** Fields of the state record a run may change (key never changes). */
const STATE_FIELDS = [
	"bundles",
	"checkedAt",
	"fetches",
	"lastResult",
	"lastRunAt",
	"notified",
	"storeVersion",
	"waitingFor",
] as const satisfies readonly (keyof UpdateStateRecord)[];

/** Fields that may be absent from the state record. */
type OptionalField =
	| "checkedAt"
	| "lastResult"
	| "lastRunAt"
	| "storeVersion"
	| "waitingFor";

export interface StateChanges {
	/** The newest store check of this run; saved only when newer than the saved one. */
	checkedAt?: Date;
	set: Partial<UpdateStateRecord>;
	unset: OptionalField[];
}

/**
 * The fields a run changed between the state it read and the state it
 * ends with. Only these are saved, so a run does not undo what another
 * command (an unlocked `check`) saved meanwhile.
 */
export function stateChanges(
	before: UpdateStateRecord,
	after: UpdateStateRecord
): StateChanges {
	const changes: StateChanges = { set: {}, unset: [] };
	for (const field of STATE_FIELDS) {
		const value = after[field];
		if (JSON.stringify(value) === JSON.stringify(before[field])) {
			continue;
		}
		if (value === undefined) {
			changes.unset.push(field as OptionalField);
		} else if (field === "checkedAt") {
			changes.checkedAt = value as Date;
		} else {
			Object.assign(changes.set, { [field]: value });
		}
	}
	return changes;
}

/** A saved state with a run's changes applied (the file store's update). */
export function applyChanges(
	saved: UpdateStateRecord,
	changes: StateChanges
): UpdateStateRecord {
	const next: UpdateStateRecord = { ...saved, ...changes.set };
	for (const field of changes.unset) {
		delete next[field];
	}
	if (
		changes.checkedAt &&
		!(saved.checkedAt && saved.checkedAt >= changes.checkedAt)
	) {
		next.checkedAt = changes.checkedAt;
	}
	return next;
}
