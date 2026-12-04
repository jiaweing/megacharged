import mongoose from "mongoose";

import { LOCAL_DATABASE_URL } from "./local";

const SERVER_SELECTION_TIMEOUT_MS = 5000;

export interface TestDatabase {
	/** Drops the throwaway database and closes the connection. */
	close: () => Promise<void>;
	name: string;
}

/**
 * Connects mongoose to a new, uniquely named throwaway database for one test
 * file. The server comes from MOCODB_TEST_DATABASE_URL, or else this project's
 * local MongoDB; the real `mocodb` database is never touched.
 */
export async function connectTestDatabase(
	label: string
): Promise<TestDatabase> {
	const name = `mocodb_test_${label}_${process.pid}_${Date.now()}`;
	await mongoose.connect(
		process.env.MOCODB_TEST_DATABASE_URL ?? LOCAL_DATABASE_URL,
		{ dbName: name, serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS }
	);
	return {
		close: async () => {
			await mongoose.connection.dropDatabase();
			await mongoose.disconnect();
		},
		name,
	};
}
