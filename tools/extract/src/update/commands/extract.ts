import { join } from "node:path";

import { processGameFile } from "../bundle-verdicts";
import type { CommandOutcome, RunContext } from "../context";
import { checkFreeDisk } from "../disk";
import { extractBundle } from "../extract-step";
import {
	deleteProcessed,
	type GameFile,
	requireSetting,
	waitingFor,
} from "../game-file";
import { writeHandover } from "../handover";
import { modelToolsOf } from "../model-steps";
import { InboxSource } from "../sources";
import { isNewer } from "../state";
import { fetchStoreVersion } from "../store-version";
import { checkOutcome, liveVersionOf } from "./check";

/** The game file of `--apk`, else the newest settled file of the inbox. */
export function findGameFile(ctx: RunContext): GameFile | undefined {
	if (ctx.config.apk) {
		return { path: ctx.config.apk, source: "apk" };
	}
	const inbox = requireSetting(
		ctx.config.inbox,
		"MOCODB_UPDATE_INBOX or --apk"
	);
	const path = new InboxSource(inbox, () => ctx.deps.now().getTime()).find();
	return path ? { path, source: "inbox" } : undefined;
}

/** Signature, version, data, art and models of one game file into `<runDir>/data`. */
export const extractGameFile = (
	ctx: RunContext,
	file: GameFile,
	expected: string | undefined
) =>
	extractBundle(file.path, join(ctx.runDir, "data"), {
		astcenc: requireSetting(ctx.config.astcenc, "ASTCENC"),
		expected,
		extractData: ctx.deps.extractData,
		log: ctx.deps.log,
		modelTools: modelToolsOf(ctx.config),
		pin: ctx.deps.signerPin,
		source: file.source,
		steps: ctx.steps,
	});

/**
 * An empty inbox: up to date when the store version is already live (from
 * the database, or MOCODB_UPDATE_STATUS_URL as for fetch), else waiting.
 */
async function nothingToExtract(
	ctx: RunContext,
	storeVersion: string | undefined
): Promise<CommandOutcome> {
	if (storeVersion) {
		const liveVersion = await liveVersionOf(ctx);
		if (!isNewer(storeVersion, liveVersion)) {
			return checkOutcome(storeVersion, liveVersion);
		}
	}
	return waitingFor(storeVersion);
}

/**
 * `extract` (build-1): takes the game file, checks that it holds the store
 * version (any version with --force) and the pinned signature, extracts
 * the data, draws the art and writes the hand-over tarball and its JSON.
 */
export async function runExtract(ctx: RunContext): Promise<CommandOutcome> {
	checkFreeDisk(
		ctx.config.workDir,
		ctx.config.minFreeBytes,
		ctx.deps.freeBytes
	);
	const expected = ctx.config.force
		? undefined
		: await ctx.steps.run("check", () => fetchStoreVersion(ctx.deps.fetcher));
	const file = findGameFile(ctx);
	if (!file) {
		return await nothingToExtract(ctx, expected);
	}
	return await processGameFile(ctx, file, expected, async () => {
		const { bundle, manifest } = await extractGameFile(ctx, file, expected);
		const out = ctx.config.out ?? join(ctx.config.workDir, "handover");
		const handover = await ctx.steps.run("handover", () =>
			writeHandover(
				join(ctx.runDir, "data"),
				out,
				manifest,
				bundle,
				ctx.steps.steps
			)
		);
		deleteProcessed(ctx, file);
		ctx.deps.log(`hand-over ${handover.tarball} (${handover.size} bytes)`);
		return {
			bundle,
			gameVersion: manifest.gameVersion,
			handover,
			result: "extracted",
			storeVersion: expected,
		};
	});
}
