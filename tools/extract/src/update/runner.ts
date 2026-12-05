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
import { acquireLock } from "./lock";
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
 * the settings, connect, take the lock, read the state, run the command,
 * clean the work folder, decide `notify`, save the state and the run
 * record. A run that cannot take the lock writes no state: the run holding
 * the lock owns it. Command modules load on demand, so `check` and
 * `import` never load the art code.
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
/** Every rejected file is reported: each one is a different file moved aside. */
const EVERY_TIME = new Set(["rejected"]);
/** Failures reported once per incident: a good run makes them reportable again. */
const INCIDENTS: UpdateResult[] = [
	"check-failed",
	"failed",
	"refused",
	"brake-tripped",
];

const storeFor = (config: UpdateConfig, database: boolean): StateStore => {
	const store = database
		? new DatabaseStateStore()
		: new FileStateStore(config.workDir);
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
	let notify = event !== undefined && EVERY_TIME.has(event);
	if (event && !notify) {
		({ notify, state: next } = notice(
			next,
			event,
			outcome.gameVersion ?? outcome.waitingFor ?? outcome.storeVersion
		));
	}
	return { notify, state: afterRun(next, outcome.result, now) };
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
		}
		const store = storeFor(config, useDatabase);
		ctx = {
			config,
			database: useDatabase,
			deps,
			runDir: join(config.workDir, `run-${startedAt.getTime()}-${process.pid}`),
			state: await store.read(),
			steps,
			store,
		};
		mkdirSync(ctx.runDir, { recursive: true });
		outcome = await (await COMMANDS[config.command]())(ctx);
	} catch (error) {
		outcome = { error: (error as Error).message, result: resultOf(error) };
	} finally {
		if (ctx) {
			rmSync(ctx.runDir, { force: true, recursive: true });
		}
		release?.();
	}
	const { event: _event, ...fields } = outcome;
	const finished = ctx
		? finish(ctx.state, outcome, deps.now())
		: { notify: true, state: undefined };
	const summary: UpdateSummary = {
		...fields,
		command: (config?.command ?? argv[0] ?? "run") as UpdateCommand,
		database,
		dryRun: config?.dryRun ?? false,
		exitCode: exitCodeFor(outcome.result),
		notify: finished.notify,
		steps: steps.steps,
	};
	try {
		if (ctx && finished.state) {
			await ctx.store.write(finished.state);
			await ctx.store.addRun({ ...summary, endedAt: deps.now(), startedAt });
		}
	} catch (error) {
		summary.error = [
			summary.error,
			`state not saved: ${(error as Error).message}`,
		]
			.filter(Boolean)
			.join("; ");
	} finally {
		if (connected) {
			await deps.disconnect();
		}
	}
	return summary;
}
