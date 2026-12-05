import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";

import { LOCK_FILE } from "../src/update/lock";
import { FileStateStore, type StateStore } from "../src/update/state-store";
import { folders, initModels, updateWith } from "./update-harness";

/* The runner around every command: the work folder, the lock, the state and the last line. */

let database: TestDatabase | undefined;

beforeAll(async () => {
	database = await connectTestDatabase("update_runner");
	await initModels();
});

afterAll(async () => {
	await database?.close();
});

const refusedImport = [
	"import",
	"--from",
	"missing.tar.gz",
	"--sha256",
	"0".repeat(64),
];

describe("runner", () => {
	test("removes the run folders of killed runs once it holds the lock", async () => {
		const host = folders();
		mkdirSync(join(host.work, "run-1700000000000-4242", "data", "_apks"), {
			recursive: true,
		});
		mkdirSync(join(host.work, "handover"), { recursive: true });
		await updateWith(host.env)(refusedImport);
		expect(readdirSync(host.work)).toEqual(["handover"]);
	});

	test("an unlocked check leaves the run folders alone", async () => {
		const host = folders();
		const leftover = join(host.work, "run-1700000000000-4242");
		mkdirSync(leftover, { recursive: true });
		await updateWith(host.env)(["check"]);
		expect(existsSync(leftover)).toBe(true);
	});

	test("saves the state while it still holds the lock", async () => {
		const host = folders();
		const files = new FileStateStore(host.work);
		const lockHeld: boolean[] = [];
		const stateStore: StateStore = {
			addRun: (run) => files.addRun(run),
			read: () => files.read(),
			write: (after, before) => {
				lockHeld.push(existsSync(join(host.work, LOCK_FILE)));
				return files.write(after, before);
			},
		};
		const summary = await updateWith(host.env)(refusedImport, { stateStore });
		expect(summary.result).toBe("failed");
		expect(lockHeld).toEqual([true]);
		expect(existsSync(join(host.work, LOCK_FILE))).toBe(false);
	});

	test("prints the summary even when the database disconnect fails", async () => {
		const host = folders();
		const summary = await updateWith(host.env)(["check"], {
			disconnect: () => Promise.reject(new Error("socket closed")),
		});
		expect(summary.result).toBe("waiting");
		expect(summary.error).toBe("disconnect failed: socket closed");
		expect(JSON.parse(JSON.stringify(summary)).exitCode).toBe(10);
	});
});
