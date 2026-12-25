import { rmSync } from "node:fs";

import type { UpdateBundle } from "@mocodb/game-data/update";

import type { CommandOutcome, RunContext } from "./context";
import { attemptFor, fetchDecision, recordAttempt } from "./fetch-policy";
import { rejectFile } from "./inbox";
import { resultOf, UpdateFailure } from "./outcome";
import { InboxSource } from "./sources";

/**
 * Finding the game file (`--apk`, the inbox, or a download into the inbox)
 * and what happens to it afterwards: deleted after a good run when it came
 * from the inbox, moved to inbox/rejected when it fails the checks.
 */

export interface GameFile {
	path: string;
	source: UpdateBundle["source"];
}

export type FetchStep =
	| { file: string; kind: "file" }
	| { kind: "stop"; outcome: CommandOutcome };

/**
 * Downloads the store version into the inbox within the fetch limits, or
 * says why not. A file already in the inbox is used as it is.
 */
export async function fetchIntoInbox(
	ctx: RunContext,
	storeVersion: string,
	inbox: string
): Promise<FetchStep> {
	const waiting = new InboxSource(inbox, () => ctx.deps.now().getTime()).find();
	if (waiting) {
		return { file: waiting, kind: "file" };
	}
	const decision = fetchDecision(ctx.state, storeVersion);
	if (decision !== "download") {
		const attempt = attemptFor(ctx.state, storeVersion);
		return {
			kind: "stop",
			outcome:
				decision === "downloaded"
					? {
							event: "waiting",
							fetch: attempt,
							note: `${storeVersion} was downloaded before and is not downloaded again; put the game file in the inbox`,
							result: "waiting",
							storeVersion,
							waitingFor: storeVersion,
						}
					: {
							event: "fetch-gave-up",
							fetch: attempt,
							note: "download given up for this version; put the game file in the inbox",
							result: "waiting",
							storeVersion,
							waitingFor: storeVersion,
						},
		};
	}
	ctx.deps.log(`downloading ${storeVersion} from ${ctx.deps.fetchSource.name}`);
	const before = ctx.state;
	await saveStartedAttempt(ctx, storeVersion);
	const outcome = await ctx.steps.run("download", () =>
		ctx.deps.fetchSource.fetch(storeVersion, inbox, ctx.config.maxBundleBytes)
	);
	ctx.state = recordAttempt(before, storeVersion, outcome, ctx.deps.now());
	if (outcome.ok) {
		return { file: outcome.file, kind: "file" };
	}
	const attempt = attemptFor(ctx.state, storeVersion);
	return {
		kind: "stop",
		outcome: {
			error: outcome.error,
			event: attempt?.result === "gave-up" ? "fetch-gave-up" : "fetch-failed",
			fetch: attempt,
			result: "waiting",
			storeVersion,
			waitingFor: storeVersion,
		},
	};
}

/** What the state says of a download whose run never came back. */
export const KILLED_RUN = "the run ended before the download did";

/**
 * Saves the download attempt before the first request, counted as a failed
 * run. A run that is killed while it downloads (a timeout, no memory, a
 * reboot) has then used one of the version's tries; a run that comes back
 * replaces the entry with what really happened.
 */
async function saveStartedAttempt(
	ctx: RunContext,
	storeVersion: string
): Promise<void> {
	const started = recordAttempt(
		ctx.state,
		storeVersion,
		{ error: KILLED_RUN, hard: false, ok: false },
		ctx.deps.now()
	);
	await ctx.store.write(started, ctx.initialState);
	/* The run's last save is compared with what is saved now. */
	ctx.initialState = started;
}

/** The waiting outcome when no game file is there for the version. */
export const waitingFor = (version: string | undefined): CommandOutcome => ({
	event: "waiting",
	note: "no game file in the inbox",
	result: "waiting",
	storeVersion: version,
	waitingFor: version,
});

/**
 * Runs the work on a game file. A rejected inbox file moves to
 * inbox/rejected with the reason; a file given with --apk is never moved.
 */
export async function withGameFile(
	ctx: RunContext,
	file: GameFile,
	work: () => Promise<CommandOutcome>
): Promise<CommandOutcome> {
	try {
		return await work();
	} catch (error) {
		if (resultOf(error) !== "rejected") {
			throw error;
		}
		const reason = (error as Error).message;
		if (file.source === "inbox" && ctx.config.inbox && !ctx.config.dryRun) {
			rejectFile(ctx.config.inbox, file.path, reason);
		}
		return {
			error: reason,
			event: "rejected",
			note:
				file.source === "inbox"
					? "the game file was moved to inbox/rejected"
					: undefined,
			result: "rejected",
		};
	}
}

/** Deletes a processed inbox file; a file given with --apk stays. */
export function deleteProcessed(ctx: RunContext, file: GameFile): void {
	if (file.source === "inbox" && !ctx.config.dryRun) {
		rmSync(file.path, { force: true });
	}
}

export const requireSetting = <T>(value: T | undefined, name: string): T => {
	if (value === undefined) {
		throw new UpdateFailure("failed", `${name} is not set`);
	}
	return value;
};
