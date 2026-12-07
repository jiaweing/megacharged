import type { EntityKind } from "./kinds";
import type { KindCounts } from "./records";

/**
 * Shapes of the automatic update job (tools/extract/update.ts): its state
 * record, its run records and the one-line JSON summary it prints last.
 */

/** What one command run ended with; each maps to one exit code. */
export type UpdateResult =
	| "up-to-date"
	| "waiting"
	| "downloaded"
	| "extracted"
	| "imported"
	| "identical"
	| "would-import"
	| "brake-tripped"
	| "rejected"
	| "check-failed"
	| "refused"
	| "failed";

export type UpdateCommand =
	| "check"
	| "fetch"
	| "extract"
	| "import"
	| "forced-import"
	| "run";

/** Names of the brakes; `--accept <name>` overrides one. */
export const BRAKE_NAMES = [
	"missing-table",
	"record-drop",
	"unreadable-growth",
	"art-drop",
] as const;
export type BrakeName = (typeof BRAKE_NAMES)[number];

export interface UpdateBrake {
	accepted: boolean;
	message: string;
	name: BrakeName;
}

/** Duration and memory peak of one step of a run. */
export interface UpdateStep {
	/** Highest resident memory of a child process (astcenc) during the step. */
	childPeakRssMb?: number;
	name: string;
	/** Highest resident memory of this process during the step. */
	peakRssMb: number;
	seconds: number;
}

/** A record that the import makes visible for the first time. */
export interface NewlyVisible {
	kind: EntityKind;
	name: string;
	slug: string;
}

export interface UpdateDiffCounts {
	added: number;
	changed: number;
	removed: number;
}

/** The processed game file; the file itself is deleted after the run. */
export interface UpdateBundle {
	file: string;
	sha256: string;
	size: number;
	source: "apk" | "inbox";
	version?: string;
}

/** What the fetch step did for one store version. */
export interface FetchAttempt {
	error?: string;
	/** Runs whose download failed; the version is given up after the limit. */
	failedRuns: number;
	lastAttemptAt: Date;
	result: "downloaded" | "failed" | "gave-up";
	version: string;
}

/**
 * A game file that tripped a brake or failed in extract or import. The same
 * file (by SHA-256) is not processed again unless a person passes --force or
 * --accept, so a schedule does not unpack 3.9 GB every run for nothing.
 */
export interface BundleVerdict {
	at: Date;
	error?: string;
	result: "brake-tripped" | "failed";
	sha256: string;
	version?: string;
}

/** The one state record of the job (collection update_state, or a file on build-1). */
export interface UpdateStateRecord {
	/** Game files that tripped a brake or failed, newest last. */
	bundles: BundleVerdict[];
	/** Last successful store check. */
	checkedAt?: Date;
	fetches: FetchAttempt[];
	key: string;
	lastResult?: UpdateResult;
	lastRunAt?: Date;
	/** Events already reported with `notify: true`, as "<event>:<version>". */
	notified: string[];
	/** Store version seen by the last successful check. */
	storeVersion?: string;
	/** Newer store version whose game file has not arrived yet. */
	waitingFor?: string;
}

/** Last line of every command: what happened, for Infra's wrapper. */
export interface UpdateSummary {
	accepted?: BrakeName[];
	brakes?: UpdateBrake[];
	bundle?: UpdateBundle;
	command: UpdateCommand;
	counts?: KindCounts;
	/** Host and database name only, never the address with credentials. */
	database?: string;
	diff?: UpdateDiffCounts;
	dryRun: boolean;
	error?: string;
	exitCode: number;
	fetch?: FetchAttempt;
	gameVersion?: string;
	handover?: { json: string; sha256: string; size: number; tarball: string };
	liveVersion?: string;
	newlyVisible?: NewlyVisible[];
	/** A short note on a result that needs one, for example a file already waiting. */
	note?: string;
	/** True only the first time an event is reported for a version. */
	notify: boolean;
	releasedCounts?: KindCounts;
	result: UpdateResult;
	steps: UpdateStep[];
	storeVersion?: string;
	waitingFor?: string;
}

/** One run of the job, kept in the database (the last 50, collection update_runs). */
export interface UpdateRunRecord extends UpdateSummary {
	endedAt: Date;
	startedAt: Date;
}
