import type { CommandOutcome, RunContext } from "../context";
import { checkFreeDisk } from "../disk";
import { fetchIntoInbox, requireSetting } from "../game-file";
import { isNewer } from "../state";
import { checkOutcome, checkStore, liveVersionOf } from "./check";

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
