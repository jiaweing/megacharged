import { latestVersion } from "@mocodb/db/game-queries";
import type { StatusInfo } from "@mocodb/game-data/api";

import type { CommandOutcome, RunContext } from "../context";
import { checkFreeDisk } from "../disk";
import { fetchIntoInbox, requireSetting } from "../game-file";
import { UpdateFailure } from "../outcome";
import { isNewer } from "../state";
import { isVersionString } from "../store-version";
import { checkOutcome, checkStore } from "./check";

const STATUS_TIMEOUT_MS = 30_000;

/**
 * The live version: from the database when there is one, else from the
 * site's public GET /api/status (build-1 has no database).
 */
async function liveVersionOf(ctx: RunContext): Promise<string | undefined> {
	if (ctx.database) {
		return await latestVersion();
	}
	const url = requireSetting(
		ctx.config.statusUrl,
		"MOCODB_UPDATE_STATUS_URL (or DATABASE_URL)"
	);
	let response: Response;
	try {
		response = await ctx.deps.fetcher(url, {
			signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
		});
	} catch (error) {
		// biome-ignore lint/style/useErrorCause: the cause is passed in the options, the third argument of UpdateFailure
		throw new UpdateFailure(
			"failed",
			`the live version could not be read from ${url}: ${(error as Error).message}`,
			{ cause: error }
		);
	}
	if (response.status === 404) {
		return;
	}
	const status = (await response
		.json()
		.catch(() => ({}))) as Partial<StatusInfo>;
	if (
		!(response.ok && status.gameVersion && isVersionString(status.gameVersion))
	) {
		throw new UpdateFailure(
			"failed",
			`the live version could not be read from ${url} (${response.status})`
		);
	}
	return status.gameVersion;
}

/**
 * `fetch` (build-1, before extract): when the store has a newer version
 * than the live one, download its game file into the inbox within the
 * fetch limits.
 */
export async function runFetch(ctx: RunContext): Promise<CommandOutcome> {
	const inbox = requireSetting(ctx.config.inbox, "MOCODB_UPDATE_INBOX");
	checkFreeDisk(inbox, ctx.config.minFreeBytes, ctx.deps.freeBytes);
	const liveVersion = await liveVersionOf(ctx);
	const storeVersion = await checkStore(ctx, liveVersion);
	if (!isNewer(storeVersion, liveVersion)) {
		return checkOutcome(storeVersion, liveVersion);
	}
	const step = await fetchIntoInbox(ctx, storeVersion, inbox);
	if (step.kind === "stop") {
		return { ...step.outcome, liveVersion };
	}
	return {
		liveVersion,
		note: `the game file is in the inbox: ${step.file}`,
		result: "downloaded",
		storeVersion,
	};
}
