import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { UpdateRunModel, UpdateStateModel } from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { UpdateRunRecord } from "@mocodb/game-data/update";

import { emptyState } from "../src/update/state";
import {
	DatabaseStateStore,
	FileStateStore,
	KEPT_RUNS,
	ReadOnlyStateStore,
	type StateStore,
} from "../src/update/state-store";
import { tempDir } from "./helpers";

/* The state record and the last 50 runs, in the database and in files. */

let database: TestDatabase | undefined;

beforeAll(async () => {
	database = await connectTestDatabase("update_state");
	await Promise.all([UpdateStateModel.init(), UpdateRunModel.init()]);
});

afterAll(async () => {
	await database?.close();
});

const run = (minute: number): UpdateRunRecord => ({
	command: "check",
	dryRun: false,
	endedAt: new Date(Date.UTC(2026, 11, 5, 6, minute, 30)),
	exitCode: 0,
	notify: false,
	result: "up-to-date",
	startedAt: new Date(Date.UTC(2026, 11, 5, 6, minute)),
	steps: [{ name: "check", peakRssMb: 80, seconds: 0.4 }],
});

const stores: [string, () => StateStore][] = [
	["database", () => new DatabaseStateStore()],
	["file", () => new FileStateStore(tempDir())],
];

describe.each(stores)("%s state store", (_name, makeStore) => {
	test("starts empty and keeps what was written", async () => {
		const store = makeStore();
		expect(await store.read()).toEqual(emptyState());
		const state = {
			...emptyState(),
			checkedAt: new Date("2026-12-05T06:00:00Z"),
			fetches: [
				{
					failedRuns: 1,
					lastAttemptAt: new Date("2026-12-05T06:01:00Z"),
					result: "failed" as const,
					version: "14.5.0",
				},
			],
			lastResult: "waiting" as const,
			notified: ["waiting:14.5.0"],
			storeVersion: "14.5.0",
			waitingFor: "14.5.0",
		};
		await store.write(state);
		expect(await store.read()).toMatchObject(state);
	});

	test("keeps the last 50 runs", async () => {
		const store = makeStore();
		for (let minute = 0; minute < KEPT_RUNS + 5; minute += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: runs are added in order
			await store.addRun(run(minute));
		}
		if (store instanceof DatabaseStateStore) {
			expect(await UpdateRunModel.countDocuments()).toBe(KEPT_RUNS);
			const oldest = await UpdateRunModel.findOne()
				.sort({ startedAt: 1 })
				.lean();
			expect(oldest?.startedAt.getUTCMinutes()).toBe(5);
		}
	});
});

test("a dry run reads the state but writes nothing", async () => {
	const inner = new FileStateStore(tempDir());
	await inner.write({ ...emptyState(), storeVersion: "1.0.0" });
	const store: StateStore = new ReadOnlyStateStore(inner);
	await store.write({ ...emptyState(), storeVersion: "2.0.0" });
	await store.addRun(run(1));
	expect((await store.read()).storeVersion).toBe("1.0.0");
});
