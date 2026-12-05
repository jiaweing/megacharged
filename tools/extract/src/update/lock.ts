import {
	closeSync,
	mkdirSync,
	openSync,
	readFileSync,
	rmSync,
	writeSync,
} from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";

import { UpdateFailure } from "./outcome";

/**
 * One run at a time: a lock file in the work folder with the owner's pid,
 * host and start time. A lock is stale when its process is gone (same host)
 * or when it is older than the longest run could take (another host, for
 * example a container that was killed).
 */

export const LOCK_FILE = "update.lock";
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

export interface LockInfo {
	command: string;
	host: string;
	pid: number;
	startedAt: string;
}

export interface LockDeps {
	host: string;
	isAlive: (pid: number) => boolean;
	maxAgeMs: number;
	now: () => Date;
	pid: number;
}

const processAlive = (pid: number): boolean => {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		/* EPERM: the process exists but belongs to someone else. */
		return (error as NodeJS.ErrnoException).code === "EPERM";
	}
};

export const systemLockDeps = (): LockDeps => ({
	host: hostname(),
	isAlive: processAlive,
	maxAgeMs: MAX_AGE_MS,
	now: () => new Date(),
	pid: process.pid,
});

export function isStale(lock: LockInfo | null, deps: LockDeps): boolean {
	if (!lock) {
		return true;
	}
	const age = deps.now().getTime() - new Date(lock.startedAt).getTime();
	if (!(age < deps.maxAgeMs)) {
		return true;
	}
	if (lock.host !== deps.host) {
		return false;
	}
	/* Our own pid in the lock means an earlier process (a container restart). */
	return lock.pid === deps.pid || !deps.isAlive(lock.pid);
}

/** The lock's content; null when it cannot be read (it counts as stale). */
const readLock = (path: string): LockInfo | null => {
	try {
		return JSON.parse(readFileSync(path, "utf8")) as LockInfo;
	} catch {
		return null;
	}
};

/** Takes the lock or throws; returns the function that releases it. */
export function acquireLock(
	dir: string,
	command: string,
	deps: LockDeps = systemLockDeps()
): () => void {
	mkdirSync(dir, { recursive: true });
	const path = join(dir, LOCK_FILE);
	const info: LockInfo = {
		command,
		host: deps.host,
		pid: deps.pid,
		startedAt: deps.now().toISOString(),
	};
	for (let attempt = 0; attempt < 2; attempt += 1) {
		try {
			const fd = openSync(path, "wx");
			writeSync(fd, JSON.stringify(info));
			closeSync(fd);
			return () => rmSync(path, { force: true });
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
				throw error;
			}
			const held = readLock(path);
			if (!isStale(held, deps)) {
				// biome-ignore lint/style/useErrorCause: the cause is passed in the options, the third argument of UpdateFailure
				throw new UpdateFailure(
					"failed",
					`another run holds the lock (${held?.command} pid ${held?.pid} on ${held?.host} since ${held?.startedAt}); when no update run is going on, remove ${path}`,
					{ cause: error }
				);
			}
			rmSync(path, { force: true });
		}
	}
	throw new UpdateFailure("failed", `could not take the lock ${path}`);
}
