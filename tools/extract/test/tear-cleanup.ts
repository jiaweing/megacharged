/**
 * Drops the throwaway databases of one tear run. `bun run test:tear`
 * (scripts/tear.ts) runs it at the end, pass or fail, because tear stops its
 * host processes without a last hook in which they could drop their own:
 *
 *   bun tools/extract/test/tear-cleanup.ts <run id>
 *
 * Only databases named `mocodb_tear_<run id>_...` are dropped, on the server
 * of the other tests (MOCODB_TEST_DATABASE_URL, else the local one).
 */
import { LOCAL_DATABASE_URL } from "@mocodb/db/local";
import mongoose from "mongoose";

/** Every tear test database starts with this, then the run id and a "_". */
export const TEAR_DB_PREFIX = "mocodb_tear_";

const RUN_ID = /^[a-z0-9]+$/i;

/** Drops the run's databases and returns their names. */
export async function dropTearDatabases(run: string): Promise<string[]> {
	if (!RUN_ID.test(run)) {
		throw new Error(
			`tear cleanup: a run id is letters and digits, got "${run}"`
		);
	}
	const prefix = `${TEAR_DB_PREFIX}${run}_`;
	const connection = await mongoose
		.createConnection(
			process.env.MOCODB_TEST_DATABASE_URL ?? LOCAL_DATABASE_URL,
			{ serverSelectionTimeoutMS: 5000 }
		)
		.asPromise();
	try {
		const client = connection.getClient();
		const { databases } = await client
			.db()
			.admin()
			.listDatabases({ nameOnly: true });
		const names = databases
			.map(({ name }) => name)
			.filter((name) => name.startsWith(prefix));
		for (const name of names) {
			// biome-ignore lint/performance/noAwaitInLoops: a few databases, one at a time
			await client.db(name).dropDatabase();
		}
		return names;
	} finally {
		await connection.close();
	}
}

if (import.meta.main) {
	const run = process.argv[2] ?? "";
	const dropped = await dropTearDatabases(run);
	console.log(`tear: dropped ${dropped.length} test database(s) of run ${run}`);
}
