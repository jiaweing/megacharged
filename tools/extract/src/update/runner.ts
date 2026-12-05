import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import { LOCAL_DATABASE_URL } from "@mocodb/db/local";
import type {
	UpdateCommand,
	UpdateResult,
	UpdateStateRecord,
	UpdateSummary,
} from "@mocodb/game-data/update";

import { type Env, parseConfig, type UpdateConfig } from "./config";
import type { CommandOutcome, RunContext, UpdateDeps } from "./context";
import { describeDatabase } from "./database";
import { acquireLock, RUN_DIR_PREFIX, removeLeftoverRuns } from "./lock";
import { StepRecorder } from "./measure";
import { exitCodeFor, resultOf } from "./outcome";
import { afterRun, notice } from "./state";
import {
	DatabaseStateStore,
	FileStateStore,
	ReadOnlyStateStore,
	type StateStore,
} from "./state-store";

/**
 * Runs one command of tools/extract/update.ts from start to summary: parse
 * the settings, connect, take the lock (and remove what killed runs left in
 * the work folder), read the state, run the command, decide `notify`, save
 * the state and the run record, clean up, release the lock. A run that
 * cannot take the lock writes no state: the run holding the lock owns it.
 * Command modules load on demand, so `check` and `import` never load the
 * art code.
 */

type Command = (ctx: RunContext) => Promise<CommandOutcome>;

const COMMANDS: Record<UpdateCommand, () => Promise<Command>> = {
	check: async () => (await import("./commands/check")).runCheck,
	extract: async () => (await import("./commands/extract")).runExtract,
	fetch: async () => (await import("./commands/fetch")).runFetch,
	"forced-import": async () =>
		(await import("./commands/import")).runForcedImport,
	import: async () => {
		const { runImport } = await import("./commands/import");
		return (ctx) => runImport(ctx);
	},
	run: async () => (await import("./commands/run")).runAll,
};

/** Commands that always use the database; fetch and extract only when DATABASE_URL is set. */
const DATABASE_COMMANDS = new Set<UpdateCommand>([
	"check",
	"import",
	"forced-import",
	"run",
]);
const LOCKED_COMMANDS = new Set<UpdateCommand>([
	"fetch",
	"extract",
	"import",
	"forced-import",
	"run",
]);
const GOOD_RESULTS = new Set<UpdateResult>([
	"up-to-date",
	"downloaded",
	"extracted",
	"imported",
	"identical",
	"would-import",
]);
/**
 * Events that report the same thing for a version: the job waits for a game
 * file, whether nothing was tried yet or the download failed or was given up.
 */
const EVENT_KIND: Record<string, string> = {
	"fetch-failed": "waiting",
	"fetch-gave-up": "waiting",
};
/**
 * A rejected game file is reported with its version; the wait for a new
 * file that follows is the same story and not reported again.
 */
const ALSO_REPORTED: Record<string, string[]> = { rejected: ["waiting"] };
/** Failures reported once per incident: a good run makes them reportable again. */
const INCIDENTS: UpdateResult[] = [
	"check-failed",
	"failed",
	"refused",
	"brake-tripped",
];

const storeFor = (
	config: UpdateConfig,
	database: boolean,
	deps: UpdateDeps
): StateStore => {
	const store =
		deps.stateStore ??
		(database ? new DatabaseStateStore() : new FileStateStore(config.workDir));
	return config.dryRun ? new ReadOnlyStateStore(store) : store;
};

/** Decides `notify` and the state saved after the run. */
function finish(
	state: UpdateStateRecord,
	outcome: CommandOutcome,
	now: Date
): { notify: boolean; state: UpdateStateRecord } {
	let next = state;
	if (GOOD_RESULTS.has(outcome.result)) {
		next = {
			...next,
			notified: next.notified.filter(
				(key) => !INCIDENTS.some((incident) => key.startsWith(`${incident}:`))
			),
		};
	}
	const event =
		outcome.event ??
		(GOOD_RESULTS.has(outcome.result) ? undefined : outcome.result);
	if (!event) {
		return { notify: false, state: afterRun(next, outcome.result, now) };
	}
	const version =
		outcome.gameVersion ?? outcome.waitingFor ?? outcome.storeVersion;
	const reported = notice(next, EVENT_KIND[event] ?? event, version);
	next = reported.state;
	for (const kind of ALSO_REPORTED[event] ?? []) {
		next = notice(next, kind, version).state;
	}
	return {
		notify: reported.notify,
		state: afterRun(next, outcome.result, now),
	};
}

/** Saves the state and the run record; a failure is added to the summary. */
async function save(
	ctx: RunContext,
	finished: UpdateStateRecord,
	summary: UpdateSummary,
	startedAt: Date
): Promise<void> {
	try {
		await ctx.store.write(finished, ctx.initialState);
		await ctx.store.addRun({ ...summary, endedAt: ctx.deps.now(), startedAt });
	} catch (error) {
		addError(summary, `state not saved: ${(error as Error).message}`);
	}
}

const addError = (summary: UpdateSummary, message: string): void => {
	summary.error = [summary.error, message].filter(Boolean).join("; ");
};

/** Builds the summary of a finished command and decides `notify`. */
function summarize(
	argv: string[],
	config: UpdateConfig | undefined,
	ctx: RunContext | undefined,
	outcome: CommandOutcome,
	extra: { database?: string; steps: StepRecorder }
): { state?: UpdateStateRecord; summary: UpdateSummary } {
	const { event: _event, ...fields } = outcome;
	const finished = ctx
		? finish(ctx.state, outcome, ctx.deps.now())
		: { notify: true, state: undefined };
	return {
		state: finished.state,
		summary: {
			...fields,
			command: (config?.command ?? argv[0] ?? "run") as UpdateCommand,
			database: extra.database,
			dryRun: config?.dryRun ?? false,
			exitCode: exitCodeFor(outcome.result),
			notify: finished.notify,
			steps: extra.steps.steps,
		},
	};
}

/** Removes the run folder and releases the lock; a failure is added to the summary. */
function cleanUp(
	summary: UpdateSummary,
	runDir: string | undefined,
	release: (() => void) | undefined
): void {
	try {
		if (runDir) {
			rmSync(runDir, { force: true, recursive: true });
		}
	} catch (error) {
		addError(summary, `run folder not removed: ${(error as Error).message}`);
	} finally {
		release?.();
	}
}

export async function runUpdate(
	argv: string[],
	env: Env,
	deps: UpdateDeps
): Promise<UpdateSummary> {
	const startedAt = deps.now();
	const steps = new StepRecorder();
	let config: UpdateConfig | undefined;
	let ctx: RunContext | undefined;
	let database: string | undefined;
	let connected = false;
	let release: (() => void) | undefined;
	let outcome: CommandOutcome;
	try {
		config = parseConfig(argv, env);
		const useDatabase =
			DATABASE_COMMANDS.has(config.command) || config.databaseUrl !== undefined;
		if (useDatabase) {
			const url = config.databaseUrl ?? LOCAL_DATABASE_URL;
			database = describeDatabase(url);
			await deps.connect(url);
			connected = true;
		}
		if (LOCKED_COMMANDS.has(config.command)) {
			release = acquireLock(config.workDir, config.command, deps.lockDeps());
			removeLeftoverRuns(config.workDir);
		}
		const store = storeFor(config, useDatabase, deps);
		const state = await store.read();
		ctx = {
			config,
			database: useDatabase,
			deps,
			initialState: state,
			runDir: join(
				config.workDir,
				`${RUN_DIR_PREFIX}${startedAt.getTime()}-${process.pid}`
			),
			state,
			steps,
			store,
		};
		if (release) {
			mkdirSync(ctx.runDir, { recursive: true });
		}
		outcome = await (await COMMANDS[config.command]())(ctx);
	} catch (error) {
		outcome = { error: (error as Error).message, result: resultOf(error) };
	}
	const { state, summary } = summarize(argv, config, ctx, outcome, {
		database,
		steps,
	});
	/* The state is saved while the lock is still held. */
	if (ctx && state) {
		await save(ctx, state, summary, startedAt);
	}
	cleanUp(summary, release ? ctx?.runDir : undefined, release);
	if (connected) {
		await deps.disconnect().catch((error: Error) => {
			addError(summary, `disconnect failed: ${error.message}`);
		});
	}
	return summary;
}
