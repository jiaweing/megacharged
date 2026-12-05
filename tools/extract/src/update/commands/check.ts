import { latestVersion } from "@mocodb/db/game-queries";
import type { StatusInfo } from "@mocodb/game-data/api";

import type { CommandOutcome, RunContext } from "../context";
import { requireSetting } from "../game-file";
import { UpdateFailure } from "../outcome";
import { afterCheck, isNewer } from "../state";
import { fetchStoreVersion, isVersionString } from "../store-version";

const STATUS_TIMEOUT_MS = 30_000;

/**
 * The live version: from the database when there is one, else from the
 * site's public GET /api/status (build-1 has no database).
 */
export async function liveVersionOf(
	ctx: RunContext
): Promise<string | undefined> {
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
 * One GET of the store page, compared with the live version; the state
 * record keeps when and what it saw. A page that cannot be read is a failed
 * check, never "no new version".
 */
export async function checkStore(
	ctx: RunContext,
	liveVersion: string | undefined
): Promise<string> {
	const storeVersion = await ctx.steps.run("check", () =>
		fetchStoreVersion(ctx.deps.fetcher)
	);
	ctx.state = afterCheck(ctx.state, storeVersion, liveVersion, ctx.deps.now());
	ctx.deps.log(`store ${storeVersion}, live ${liveVersion ?? "none"}`);
	return storeVersion;
}

/** The outcome of a check: up to date, or waiting for the newer version. */
export const checkOutcome = (
	storeVersion: string,
	liveVersion: string | undefined
): CommandOutcome =>
	isNewer(storeVersion, liveVersion)
		? {
				event: "waiting",
				liveVersion,
				result: "waiting",
				storeVersion,
				waitingFor: storeVersion,
			}
		: { liveVersion, result: "up-to-date", storeVersion };

export async function runCheck(ctx: RunContext): Promise<CommandOutcome> {
	const liveVersion = await latestVersion();
	return checkOutcome(await checkStore(ctx, liveVersion), liveVersion);
}
