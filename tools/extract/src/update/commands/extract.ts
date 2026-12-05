import { join } from "node:path";

import type { CommandOutcome, RunContext } from "../context";
import { checkFreeDisk } from "../disk";
import { extractBundle } from "../extract-step";
import {
	deleteProcessed,
	type GameFile,
	requireSetting,
	waitingFor,
	withGameFile,
} from "../game-file";
import { writeHandover } from "../handover";
import { InboxSource } from "../sources";
import { fetchStoreVersion } from "../store-version";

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

/** Signature, version, data and art of one game file into `<runDir>/data`. */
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
		pin: ctx.deps.signerPin,
		source: file.source,
		steps: ctx.steps,
	});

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
		return waitingFor(expected);
	}
	return await withGameFile(ctx, file, async () => {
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
