import { join } from "node:path";

import { SHA256_HEX } from "../config";
import type { CommandOutcome, RunContext } from "../context";
import { checkFreeDisk, GB } from "../disk";
import { unpackHandover } from "../handover";
import { type ImportStepResult, importStep } from "../import-step";
import { UpdateFailure } from "../outcome";
import { afterImport } from "../state";
import { streamToFile } from "../stdin";

/** The import unpacks about 100 MB; it needs far less room than extract. */
export const IMPORT_MIN_FREE_BYTES = GB;

/**
 * The SHA-256 of a forced SSH command: SSH_ORIGINAL_COMMAND must be exactly
 * 64 lower-case hex digits. Anything else is refused and nothing imported.
 */
export function parseForcedCommand(value: string | undefined): string {
	if (value === undefined || !SHA256_HEX.test(value)) {
		throw new UpdateFailure(
			"refused",
			"SSH_ORIGINAL_COMMAND must be exactly one SHA-256 (64 lower-case hex digits); nothing imported"
		);
	}
	return value;
}

/** Summary fields of an import step, with its event to report. */
export function importOutcome(
	ctx: RunContext,
	step: ImportStepResult
): CommandOutcome {
	if (step.result === "imported" || step.result === "identical") {
		ctx.state = afterImport(ctx.state, step.gameVersion);
	}
	const events: Partial<Record<ImportStepResult["result"], string>> = {
		"brake-tripped": "brake-tripped",
		imported: "imported",
	};
	return {
		brakes: step.brakes,
		counts: step.counts,
		diff: step.diff,
		event: events[step.result],
		gameVersion: step.gameVersion,
		liveVersion: step.liveVersion,
		newlyVisible: step.newlyVisible,
		note:
			[
				step.result === "identical" ? "identical, nothing written" : "",
				...step.notes,
			]
				.filter(Boolean)
				.join("; ") || undefined,
		releasedCounts: step.releasedCounts,
		result: step.result,
	};
}

/**
 * Runs the import step on extracted data (shared with `run`); `onlyVersion`
 * limits it to that one game version.
 */
export const importData = async (
	ctx: RunContext,
	dataDir: string,
	onlyVersion?: string
): Promise<CommandOutcome> =>
	importOutcome(
		ctx,
		await importStep(dataDir, {
			accept: ctx.config.accept,
			artDir: ctx.config.artDir,
			dryRun: ctx.config.dryRun,
			force: ctx.config.force,
			hold: ctx.config.newRecords === "hold",
			hooks: ctx.deps.hooks,
			log: ctx.deps.log,
			onlyVersion,
			steps: ctx.steps,
		})
	);

/**
 * `import` (the box): the hand-over tarball from a path or stdin, its
 * SHA-256 checked before anything is unpacked, then the import step.
 */
export async function runImport(
	ctx: RunContext,
	sha256 = ctx.config.sha256,
	onlyVersion?: string
): Promise<CommandOutcome> {
	if (!sha256) {
		throw new UpdateFailure("refused", "no --sha256 given; nothing imported");
	}
	checkFreeDisk(ctx.config.workDir, IMPORT_MIN_FREE_BYTES, ctx.deps.freeBytes);
	const tarball =
		ctx.config.from ??
		(await ctx.steps.run("receive", async () => {
			const path = join(ctx.runDir, "handover.tar.gz");
			await streamToFile(ctx.deps.stdin(), path, ctx.config.maxTarballBytes);
			return path;
		}));
	const dataDir = join(ctx.runDir, "data");
	await ctx.steps.run("unpack", () => unpackHandover(tarball, sha256, dataDir));
	return await importData(ctx, dataDir, onlyVersion);
}

/**
 * `forced-import` (an authorized_keys forced command): the SHA-256 only
 * from SSH_ORIGINAL_COMMAND, the tarball only from stdin. When this host's
 * own check waits for a store version, only that version is taken, so the
 * key that may send tarballs can publish nothing else.
 */
export async function runForcedImport(
	ctx: RunContext
): Promise<CommandOutcome> {
	const sha256 = parseForcedCommand(ctx.deps.sshCommand);
	ctx.config = { ...ctx.config, from: undefined, stdin: true };
	return await runImport(ctx, sha256, ctx.state.waitingFor);
}
