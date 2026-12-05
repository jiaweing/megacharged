import { rmSync } from "node:fs";
import { basename, join } from "node:path";

import type {
	BundleVerdict,
	UpdateStateRecord,
} from "@mocodb/game-data/update";
import { sha256File } from "../extract";
import type { CommandOutcome, RunContext } from "./context";
import { type GameFile, withGameFile } from "./game-file";
import { REJECTED_DIR } from "./inbox";
import { afterOlderDownload } from "./mirror";

/**
 * What the job remembers of inbox game files. A file (by SHA-256) that
 * tripped a brake or failed in extract or import stays in the inbox; it is
 * not unpacked again every run, only when a person passes --force or
 * --accept. A rejected file that held an older version than the store's
 * was the mirror lagging: it is deleted and the download is tried again.
 */

/** Game files remembered (oldest dropped first). */
const KEPT_VERDICTS = 10;

export const verdictFor = (
	state: UpdateStateRecord,
	sha256: string
): BundleVerdict | undefined =>
	state.bundles.find((verdict) => verdict.sha256 === sha256);

const withVerdict = (
	state: UpdateStateRecord,
	sha256: string,
	verdict?: BundleVerdict
): UpdateStateRecord => ({
	...state,
	bundles: [
		...state.bundles.filter((item) => item.sha256 !== sha256),
		...(verdict ? [verdict] : []),
	].slice(-KEPT_VERDICTS),
});

/** The outcome of a run that does not process a remembered game file again. */
export function skippedOutcome(
	verdict: BundleVerdict,
	storeVersion: string | undefined
): CommandOutcome {
	const what =
		verdict.result === "brake-tripped" ? "tripped a brake" : "failed";
	return {
		error: verdict.error,
		event: "skipped",
		gameVersion: verdict.version,
		note: `this game file (SHA-256 ${verdict.sha256}) ${what} on ${verdict.at.toISOString()} and is not processed again; replace it, or run with --force or --accept <brake>`,
		result: verdict.result,
		storeVersion,
	};
}

/**
 * Runs the work on a game file (see withGameFile) with the job's memory of
 * game files: skips a remembered one, remembers a new brake trip or
 * failure, and gives a mirror that served an older version another try.
 */
export async function processGameFile(
	ctx: RunContext,
	file: GameFile,
	storeVersion: string | undefined,
	work: () => Promise<CommandOutcome>
): Promise<CommandOutcome> {
	const sha256 =
		file.source === "inbox" ? await sha256File(file.path) : undefined;
	const overridden = ctx.config.force || ctx.config.accept.length > 0;
	const known = sha256 ? verdictFor(ctx.state, sha256) : undefined;
	if (known && !overridden) {
		return skippedOutcome(known, storeVersion);
	}
	const remember = (verdict?: Omit<BundleVerdict, "at" | "sha256">) => {
		if (sha256) {
			ctx.state = withVerdict(
				ctx.state,
				sha256,
				verdict && { ...verdict, at: ctx.deps.now(), sha256 }
			);
		}
	};
	let outcome: CommandOutcome;
	try {
		outcome = await withGameFile(ctx, file, work);
	} catch (error) {
		remember({
			error: (error as Error).message,
			result: "failed",
			version: storeVersion,
		});
		throw error;
	}
	remember(
		outcome.result === "brake-tripped"
			? { result: "brake-tripped", version: outcome.gameVersion }
			: undefined
	);
	if (outcome.result !== "rejected") {
		return outcome;
	}
	return {
		storeVersion,
		...outcome,
		...mirrorLag(ctx, file, storeVersion, outcome),
	};
}

/** A rejected download of an older version: deleted, the download not used up. */
function mirrorLag(
	ctx: RunContext,
	file: GameFile,
	storeVersion: string | undefined,
	outcome: CommandOutcome
): Partial<CommandOutcome> {
	const next =
		storeVersion && outcome.error && file.source === "inbox"
			? afterOlderDownload(
					ctx.state,
					storeVersion,
					outcome.error,
					ctx.deps.now()
				)
			: undefined;
	if (!(next && ctx.config.inbox)) {
		return {};
	}
	ctx.state = next;
	if (!ctx.config.dryRun) {
		rmSync(join(ctx.config.inbox, REJECTED_DIR, basename(file.path)), {
			force: true,
		});
	}
	return {
		note: "mirror not updated yet: the downloaded file holds an older version; it was deleted and the next run downloads again",
	};
}
