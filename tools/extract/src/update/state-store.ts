import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { UpdateRunModel, UpdateStateModel } from "@mocodb/db/models/game.model";
import { UPDATE_STATE_KEY } from "@mocodb/db/status-queries";
import type {
	BundleVerdict,
	FetchAttempt,
	UpdateRunRecord,
	UpdateStateRecord,
} from "@mocodb/game-data/update";

import { applyChanges, emptyState, stateChanges } from "./state";

/**
 * Where the job keeps its state record and its last runs: the database on
 * the box, or two JSON files in the work folder on build-1, which has no
 * database. Both keep the last 50 runs. A write saves only the fields the
 * run changed against the state it read (`checkedAt` only when newer), so a
 * `check` running beside a locked run keeps what it saved.
 */

export const KEPT_RUNS = 50;

export interface StateStore {
	addRun: (run: UpdateRunRecord) => Promise<void>;
	read: () => Promise<UpdateStateRecord>;
	/** Saves the fields that differ between `before` (as read) and `after`. */
	write: (after: UpdateStateRecord, before: UpdateStateRecord) => Promise<void>;
}

export class DatabaseStateStore implements StateStore {
	async read(): Promise<UpdateStateRecord> {
		const doc = await UpdateStateModel.findOne(
			{ key: UPDATE_STATE_KEY },
			{ __v: 0, _id: 0 }
		).lean();
		return doc ? { ...emptyState(), ...doc } : emptyState();
	}

	async write(
		after: UpdateStateRecord,
		before: UpdateStateRecord
	): Promise<void> {
		const { checkedAt, set, unset } = stateChanges(before, after);
		const update: Record<string, unknown> = {};
		if (Object.keys(set).length > 0) {
			update.$set = set;
		}
		if (unset.length > 0) {
			update.$unset = Object.fromEntries(unset.map((field) => [field, 1]));
		}
		if (checkedAt) {
			update.$max = { checkedAt };
		}
		if (Object.keys(update).length === 0) {
			return;
		}
		await UpdateStateModel.updateOne({ key: UPDATE_STATE_KEY }, update, {
			upsert: true,
		});
	}

	async addRun(run: UpdateRunRecord): Promise<void> {
		await UpdateRunModel.create(run);
		const old = await UpdateRunModel.find({}, { _id: 1 })
			.sort({ startedAt: -1 })
			.skip(KEPT_RUNS)
			.lean();
		if (old.length > 0) {
			await UpdateRunModel.deleteMany({
				_id: { $in: old.map((doc) => doc._id) },
			});
		}
	}
}

const date = (value: unknown): Date | undefined =>
	typeof value === "string" ? new Date(value) : undefined;

/** Turns the ISO strings of a JSON file back into dates. */
function reviveState(raw: Record<string, unknown>): UpdateStateRecord {
	const fetches = (raw.fetches as Record<string, unknown>[] | undefined) ?? [];
	const bundles = (raw.bundles as Record<string, unknown>[] | undefined) ?? [];
	return {
		...emptyState(),
		...(raw as Partial<UpdateStateRecord>),
		bundles: bundles.map((verdict) => ({
			...(verdict as unknown as BundleVerdict),
			at: date(verdict.at) ?? new Date(0),
		})),
		checkedAt: date(raw.checkedAt),
		fetches: fetches.map((attempt) => ({
			...(attempt as unknown as FetchAttempt),
			lastAttemptAt: date(attempt.lastAttemptAt) ?? new Date(0),
		})),
		lastRunAt: date(raw.lastRunAt),
	};
}

export class FileStateStore implements StateStore {
	private readonly statePath: string;
	private readonly runsPath: string;

	constructor(dir: string) {
		mkdirSync(dir, { recursive: true });
		this.statePath = join(dir, "state.json");
		this.runsPath = join(dir, "runs.json");
	}

	read(): Promise<UpdateStateRecord> {
		return Promise.resolve(
			existsSync(this.statePath)
				? reviveState(JSON.parse(readFileSync(this.statePath, "utf8")))
				: emptyState()
		);
	}

	async write(
		after: UpdateStateRecord,
		before: UpdateStateRecord
	): Promise<void> {
		const saved = applyChanges(await this.read(), stateChanges(before, after));
		writeFileSync(this.statePath, JSON.stringify(saved, null, 1));
	}

	addRun(run: UpdateRunRecord): Promise<void> {
		const runs = existsSync(this.runsPath)
			? (JSON.parse(readFileSync(this.runsPath, "utf8")) as unknown[])
			: [];
		writeFileSync(
			this.runsPath,
			JSON.stringify([run, ...runs].slice(0, KEPT_RUNS), null, 1)
		);
		return Promise.resolve();
	}
}

/** A dry run reads the state but writes nothing. */
export class ReadOnlyStateStore implements StateStore {
	private readonly inner: StateStore;

	constructor(inner: StateStore) {
		this.inner = inner;
	}

	read(): Promise<UpdateStateRecord> {
		return this.inner.read();
	}

	write(): Promise<void> {
		return Promise.resolve();
	}

	addRun(): Promise<void> {
		return Promise.resolve();
	}
}
