import { readFileSync } from "node:fs";

import { LIVE_VERSION } from "@mocodb/db/game-queries";
import {
	GameEntityModel,
	GameVersionModel,
} from "@mocodb/db/models/game.model";
import { versionBefore } from "@mocodb/game-data/versions";

import type { PreparedImport } from "./pipeline";
import {
	compareRecords,
	type ImportRunRecord,
	type ImportTool,
	logError,
	logLine,
	type RecordBefore,
} from "./run-log";
import { buildCounts } from "./store";

/** Keeps the import run log in the database the import writes to. */

const COLLECTION = "import_runs";
/** Runs kept; an import is a rare, deliberate act, so this is years of them. */
export const KEPT_IMPORT_RUNS = 200;
const COMMIT = /^[0-9a-f]{7,40}$/;

const runs = () => {
	const { db } = GameVersionModel.db;
	if (!db) {
		throw new Error("import log: the database is not connected");
	}
	return db.collection<ImportRunRecord>(COLLECTION);
};

/** The last runs, newest first. */
export const lastImportRuns = (count: number): Promise<ImportRunRecord[]> =>
	runs()
		.find({}, { projection: { _id: 0 } })
		.sort({ _id: -1, startedAt: -1 })
		.limit(count)
		.toArray() as Promise<ImportRunRecord[]>;

async function saveRun(run: ImportRunRecord): Promise<void> {
	await runs().insertOne({ ...run }, { ignoreUndefined: true });
	const old = await runs()
		.find({}, { projection: { _id: 1 } })
		.sort({ _id: -1, startedAt: -1 })
		.skip(KEPT_IMPORT_RUNS)
		.toArray();
	if (old.length > 0) {
		await runs().deleteMany({ _id: { $in: old.map((doc) => doc._id) } });
	}
}

/** Commit from MOCODB_COMMIT and the image's Next build id, each only when known. */
export function codeVersion(
	env: Record<string, string | undefined> = process.env,
	buildFile = new URL("../../../../apps/web/.next/BUILD_ID", import.meta.url)
): Pick<ImportRunRecord, "build" | "commit"> {
	const commit = env.MOCODB_COMMIT ?? "";
	let build: string | undefined;
	try {
		build = readFileSync(buildFile, "utf8").trim() || undefined;
	} catch {
		/* Not run from a production image. */
	}
	return { build, commit: COMMIT.test(commit) ? commit : undefined };
}

/** The stored records the import is compared with, and their version. */
async function recordsBefore(
	gameVersion: string
): Promise<{ records: RecordBefore[]; version?: string }> {
	const live: string[] = await GameVersionModel.distinct(
		"gameVersion",
		LIVE_VERSION
	);
	const version = live.includes(gameVersion)
		? gameVersion
		: versionBefore(live, gameVersion);
	const records: RecordBefore[] = version
		? await GameEntityModel.find(
				{ gameVersion: version },
				{ art: 1, contentHash: 1, key: 1, kind: 1, released: 1 }
			).lean()
		: [];
	return { records, version };
}

export interface ImportLogOptions {
	gameVersion: string;
	now?: () => Date;
	tool: ImportTool;
	/** Where the JSON line goes; stdout unless a test or the update job takes it. */
	write?: (line: string) => void;
}

export interface ImportLog {
	/** Compares the built records with the stored ones; call it before anything is written. */
	compare: (
		prepared: Pick<PreparedImport, "build" | "contentVersion">
	) => Promise<void>;
}

/**
 * Runs one import and logs it, whether it ends well or throws. A log that
 * cannot be written never fails the import: it is said on the log line's
 * output instead.
 */
export async function withImportLog<T>(
	options: ImportLogOptions,
	work: (log: ImportLog) => Promise<T>
): Promise<T> {
	const now = options.now ?? (() => new Date());
	const write =
		options.write ?? ((line: string) => process.stdout.write(`${line}\n`));
	const run: Omit<ImportRunRecord, "endedAt" | "result"> = {
		...codeVersion(),
		gameVersion: options.gameVersion,
		startedAt: now(),
		tool: options.tool,
	};
	const finish = async (
		result: ImportRunRecord["result"],
		error?: unknown
	): Promise<void> => {
		const done: ImportRunRecord = {
			...run,
			endedAt: now(),
			error: error === undefined ? undefined : logError(error),
			result,
		};
		write(logLine(done));
		try {
			await saveRun(done);
		} catch (problem) {
			write(`import log not saved: ${logError(problem)}`);
		}
	};
	const log: ImportLog = {
		compare: async ({ build, contentVersion }) => {
			const before = await recordsBefore(options.gameVersion);
			run.changes = compareRecords(before.records, build.entities);
			run.comparedWith = before.version;
			run.contentVersion = contentVersion;
			run.releasedCounts = buildCounts(build).releasedCounts;
		},
	};
	let outcome: T;
	try {
		outcome = await work(log);
	} catch (error) {
		await finish("failed", error);
		throw error;
	}
	await finish("imported");
	return outcome;
}
