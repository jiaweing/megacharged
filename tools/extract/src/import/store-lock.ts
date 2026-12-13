import { randomUUID } from "node:crypto";
import { hostname } from "node:os";

import { GameVersionModel } from "@mocodb/db/models/game.model";

/**
 * One store at a time, across processes and hosts: a lease document in the
 * database the import writes to. Two imports at once (the update job and a
 * manual `import.ts`, or two manual runs) would otherwise prune each other's
 * records, drop each other's unfinished version and clash on the change log.
 * The holder renews the lease while it writes, so a crashed holder's lease
 * runs out after LEASE_MS and the next import takes over.
 */

const LOCK_ID = "store";
const COLLECTION = "store_locks";
const LEASE_MS = 10 * 60 * 1000;
const RENEW_MS = 60 * 1000;
const POLL_MS = 250;
const WAIT_MS = 30 * 60 * 1000;

interface LockDoc {
	_id: string;
	heldUntil: Date;
	owner: string;
	since: Date;
}

export interface StoreLockOptions {
	leaseMs?: number;
	pollMs?: number;
	renewMs?: number;
	/** How long to wait for another import before giving up. */
	waitMs?: number;
}

const DUPLICATE_KEY = 11_000;

const locks = () => {
	const { db } = GameVersionModel.db;
	if (!db) {
		throw new Error("store lock: the database is not connected");
	}
	return db.collection<LockDoc>(COLLECTION);
};

const sleep = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

/** Takes the lease once; false when another live holder has it. */
async function tryTake(owner: string, leaseMs: number): Promise<boolean> {
	const now = new Date();
	try {
		await locks().updateOne(
			{ _id: LOCK_ID, $or: [{ heldUntil: { $lt: now } }, { owner }] },
			{
				$set: {
					heldUntil: new Date(now.getTime() + leaseMs),
					owner,
					since: now,
				},
			},
			{ upsert: true }
		);
		return true;
	} catch (error) {
		if ((error as { code?: number }).code === DUPLICATE_KEY) {
			return false;
		}
		throw error;
	}
}

/** Runs `work` while holding the store lease, waiting for another holder first. */
export async function withStoreLock<T>(
	work: () => Promise<T>,
	options: StoreLockOptions = {}
): Promise<T> {
	const leaseMs = options.leaseMs ?? LEASE_MS;
	const waitMs = options.waitMs ?? WAIT_MS;
	const owner = `${hostname()}:${process.pid}:${randomUUID()}`;
	const startedAt = Date.now();
	// biome-ignore lint/performance/noAwaitInLoops: polling one lease, one try at a time
	while (!(await tryTake(owner, leaseMs))) {
		if (Date.now() - startedAt > waitMs) {
			const holder = await locks().findOne({ _id: LOCK_ID });
			throw new Error(
				`store lock: another import (${holder?.owner ?? "unknown"}) has been storing since ${holder?.since?.toISOString() ?? "?"}`
			);
		}
		await sleep(options.pollMs ?? POLL_MS);
	}
	const renew = setInterval(() => {
		locks()
			.updateOne(
				{ _id: LOCK_ID, owner },
				{ $set: { heldUntil: new Date(Date.now() + leaseMs) } }
			)
			.catch(() => {
				/* The next renewal tries again; the lease outlives a few misses. */
			});
	}, options.renewMs ?? RENEW_MS);
	renew.unref?.();
	try {
		return await work();
	} finally {
		clearInterval(renew);
		await locks().deleteOne({ _id: LOCK_ID, owner });
	}
}
