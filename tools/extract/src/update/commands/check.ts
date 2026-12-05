import { latestVersion } from "@mocodb/db/game-queries";

import type { CommandOutcome, RunContext } from "../context";
import { afterCheck, isNewer } from "../state";
import { fetchStoreVersion } from "../store-version";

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
