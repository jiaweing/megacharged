import { join } from "node:path";

import { latestVersion } from "@mocodb/db/game-queries";

import { processGameFile } from "../bundle-verdicts";
import type { CommandOutcome, RunContext } from "../context";
import { checkFreeDisk } from "../disk";
import {
	deleteProcessed,
	fetchIntoInbox,
	type GameFile,
	waitingFor,
} from "../game-file";
import { isNewer } from "../state";
import { checkOutcome, checkStore } from "./check";
import { extractGameFile, findGameFile } from "./extract";
import { importData } from "./import";

const KEEP_FILE = new Set(["brake-tripped", "would-import"]);

/**
 * The game file for `run`: `--apk`, the inbox, or (with an inbox and a store
 * version) a download into the inbox within the fetch limits.
 */
async function gameFileFor(
	ctx: RunContext,
	storeVersion: string | undefined
): Promise<GameFile | CommandOutcome> {
	const found = findGameFile(ctx);
	if (found) {
		return found;
	}
	if (!(storeVersion && ctx.config.inbox)) {
		return waitingFor(storeVersion);
	}
	const step = await fetchIntoInbox(ctx, storeVersion, ctx.config.inbox);
	return step.kind === "file"
		? { path: step.file, source: "inbox" }
		: step.outcome;
}

/**
 * `run`, the one-host form: check, find the game file, verify, extract,
 * draw the art, then the import step (brakes, diff, import, publish). With
 * --force the store is not asked and the bundle's own version is processed
 * even when it is not newer.
 */
export async function runAll(ctx: RunContext): Promise<CommandOutcome> {
	checkFreeDisk(
		ctx.config.workDir,
		ctx.config.minFreeBytes,
		ctx.deps.freeBytes
	);
	let storeVersion: string | undefined;
	if (!ctx.config.force) {
		const liveVersion = await latestVersion();
		storeVersion = await checkStore(ctx, liveVersion);
		if (!isNewer(storeVersion, liveVersion)) {
			return checkOutcome(storeVersion, liveVersion);
		}
	}
	const file = await gameFileFor(ctx, storeVersion);
	if (!("path" in file)) {
		return file;
	}
	return await processGameFile(ctx, file, storeVersion, async () => {
		const { bundle } = await extractGameFile(ctx, file, storeVersion);
		const outcome = await importData(ctx, join(ctx.runDir, "data"));
		if (!KEEP_FILE.has(outcome.result)) {
			deleteProcessed(ctx, file);
		}
		return { ...outcome, bundle, storeVersion };
	});
}
