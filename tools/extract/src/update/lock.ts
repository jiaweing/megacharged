import {
	closeSync,
	mkdirSync,
	openSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	utimesSync,
	writeSync,
} from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";

import { UpdateFailure } from "./outcome";

/**
 * One run at a time: a lock file in the work folder with the owner's pid,
 * host and start time. The holder touches the file every minute (a
 * heartbeat), so a lock whose file has not been touched for STALE_MS is
 * stale whatever host wrote it (a killed container, whose next run has a
 * new host name). On the same host a lock whose process is gone is stale
 * at once.
 */

export const LOCK_FILE = "update.lock";
/** Prefix of the per-run folders in the work folder. */
export const RUN_DIR_PREFIX = "run-";
const HEARTBEAT_MS = 60 * 1000;
const STALE_MS = 10 * 60 * 1000;

export interface LockInfo {
	command: string;
	host: string;
	pid: number;
	startedAt: string;
}

/** A lock as found on disk: its content and when its holder last touched it. */
export interface HeldLock extends LockInfo {
	touchedAt: Date;
}

export interface LockDeps {
	/** How often the holder touches the lock file. */
	heartbeatMs: number;
	host: string;
	isAlive: (pid: number) => boolean;
	now: () => Date;
	pid: number;
	/** A lock untouched for this long is stale on any host. */
	staleMs: number;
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
	heartbeatMs: HEARTBEAT_MS,
	host: hostname(),
	isAlive: processAlive,
	now: () => new Date(),
	pid: process.pid,
	staleMs: STALE_MS,
});

export function isStale(lock: HeldLock | null, deps: LockDeps): boolean {
	if (!lock) {
		return true;
	}
	const silent = deps.now().getTime() - lock.touchedAt.getTime();
	if (!(silent < deps.staleMs)) {
		return true;
	}
	if (lock.host !== deps.host) {
		return false;
	}
	/* Our own pid in the lock means an earlier process (a container restart). */
	return lock.pid === deps.pid || !deps.isAlive(lock.pid);
}

/** The lock's content and mtime; null when it cannot be read (it counts as stale). */
const readLock = (path: string): HeldLock | null => {
	try {
		const info = JSON.parse(readFileSync(path, "utf8")) as LockInfo;
		return { ...info, touchedAt: statSync(path).mtime };
	} catch {
		return null;
	}
};

/** Touches the lock file until released; the timer never keeps the process alive. */
function startHeartbeat(path: string, deps: LockDeps): () => void {
	const timer = setInterval(() => {
		const now = deps.now();
		try {
			utimesSync(path, now, now);
		} catch {
			/* The file is gone: the run is ending or a person removed it. */
		}
	}, deps.heartbeatMs);
	timer.unref();
	return () => clearInterval(timer);
}

/**
 * Removes the per-run folders that killed runs left in the work folder.
 * Only called while holding the lock, so no other run is using them.
 */
export function removeLeftoverRuns(dir: string): string[] {
	const leftovers = readdirSync(dir).filter((name) =>
		name.startsWith(RUN_DIR_PREFIX)
	);
	for (const name of leftovers) {
		rmSync(join(dir, name), { force: true, recursive: true });
	}
	return leftovers;
}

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
			const now = deps.now();
			utimesSync(path, now, now);
			const stopHeartbeat = startHeartbeat(path, deps);
			return () => {
				stopHeartbeat();
				rmSync(path, { force: true });
			};
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
				throw error;
			}
			const held = readLock(path);
			if (!isStale(held, deps)) {
				// biome-ignore lint/style/useErrorCause: the cause is passed in the options, the third argument of UpdateFailure
				throw new UpdateFailure(
					"failed",
					`another run holds the lock (${held?.command} pid ${held?.pid} on ${held?.host} since ${held?.startedAt}, last heartbeat ${held?.touchedAt.toISOString()}); when no update run is going on, remove ${path}`,
					{ cause: error }
				);
			}
			rmSync(path, { force: true });
		}
	}
	throw new UpdateFailure("failed", `could not take the lock ${path}`);
}
