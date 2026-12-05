import type {
	UpdateStateRecord,
	UpdateSummary,
} from "@mocodb/game-data/update";

import { type SignerPin, SUPERCELL_SIGNER } from "../apk-signature";
import type { StoreHooks } from "../import/store";
import { APKPURE_XAPK_URL, ApkpureSource, BROWSER_HEADERS } from "./apkpure";
import type { UpdateConfig } from "./config";
import { connectDatabase, disconnectDatabase } from "./database";
import { freeBytes } from "./disk";
import type { ExtractData } from "./extract-step";
import { type LockDeps, systemLockDeps } from "./lock";
import type { StepRecorder } from "./measure";
import { MirrorCheckedSource, peekMirrorVersion } from "./mirror";
import type { FetchSource } from "./sources";
import type { StateStore } from "./state-store";
import type { Fetcher } from "./store-version";

/**
 * Everything a command needs. The outside world (network, clock, disk,
 * stdin, the signer pin) comes in through UpdateDeps, so the tests can run
 * every command without the real store, site or game files.
 */

export interface UpdateDeps {
	connect: (url: string) => Promise<void>;
	disconnect: () => Promise<void>;
	/** The data and art step; defaults to the real extraction. */
	extractData?: ExtractData;
	/** Store page and status URL requests. */
	fetcher: Fetcher;
	fetchSource: FetchSource;
	freeBytes: (path: string) => number;
	hooks?: StoreHooks;
	lockDeps: () => LockDeps;
	log: (line: string) => void;
	now: () => Date;
	signerPin: SignerPin;
	/** The forced SSH command's SHA-256 (SSH_ORIGINAL_COMMAND). */
	sshCommand?: string;
	/** Where the state is kept; defaults to the database or the work folder. */
	stateStore?: StateStore;
	stdin: () => AsyncIterable<Uint8Array>;
}

export const systemDeps = (
	env: Record<string, string | undefined>
): UpdateDeps => ({
	connect: connectDatabase,
	disconnect: disconnectDatabase,
	fetcher: fetch,
	fetchSource: new MirrorCheckedSource(new ApkpureSource(), () =>
		peekMirrorVersion(fetch, APKPURE_XAPK_URL, { ...BROWSER_HEADERS })
	),
	freeBytes,
	lockDeps: systemLockDeps,
	log: (line) => process.stdout.write(`${line}\n`),
	now: () => new Date(),
	signerPin: SUPERCELL_SIGNER,
	sshCommand: env.SSH_ORIGINAL_COMMAND,
	stdin: () => process.stdin,
});

/** What a command reports; the runner adds the rest of the summary. */
export type CommandOutcome = Omit<
	UpdateSummary,
	"command" | "dryRun" | "exitCode" | "notify" | "steps" | "database"
> & {
	/** Event to report once per version ("waiting", "rejected", ...). */
	event?: string;
};

export interface RunContext {
	config: UpdateConfig;
	/** True when the commands may use the database. */
	database: boolean;
	deps: UpdateDeps;
	/** The state as read at the start; the runner saves only what changed since. */
	initialState: UpdateStateRecord;
	/** Per-run folder inside the work folder (locked commands); removed after the run. */
	runDir: string;
	/** The state record, changed by the command and saved by the runner. */
	state: UpdateStateRecord;
	steps: StepRecorder;
	store: StateStore;
}
