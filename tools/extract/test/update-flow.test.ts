import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

import { UpdateStateModel } from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";

import type { UpdateDeps } from "../src/update/context";
import type { FetchSource } from "../src/update/sources";
import { fixture } from "./helpers";
import {
	fakeExtract,
	folders,
	gameFile,
	initModels,
	storeAt,
	updateWith,
} from "./update-harness";

/*
 * Runs over several schedules: an empty inbox when nothing is newer, game
 * files that are not unpacked again, notifications once per version, and a
 * mirror that lags behind the store.
 */

let database: TestDatabase | undefined;
const box = folders();
const update = updateWith(box.env);
const stepNames = (summary: { steps: { name: string }[] }) =>
	summary.steps.map((step) => step.name);

/** A download that puts `contentVersion`'s game file into the inbox. */
const downloads = (
	contentVersion: string,
	calls: string[],
	certificate?: Uint8Array
): FetchSource => ({
	fetch: (version, inbox) => {
		calls.push(version);
		return Promise.resolve({
			file: gameFile(inbox, contentVersion, certificate),
			ok: true,
		});
	},
	name: "fake",
});

beforeAll(async () => {
	database = await connectTestDatabase("update_flow");
	await initModels();
	gameFile(box.inbox, "1.0.0.1");
	expect((await update(["run"])).result).toBe("imported");
});

afterAll(async () => {
	await database?.close();
});

describe("extract with an empty inbox", () => {
	test("is up to date when the store version is live (database)", async () => {
		const summary = await update(["extract"]);
		expect(summary).toMatchObject({
			exitCode: 0,
			liveVersion: "1.0.0",
			notify: false,
			result: "up-to-date",
		});
	});

	test("is up to date when the status URL says so (build-1, no database)", async () => {
		const build1 = folders(false);
		const fetcher: UpdateDeps["fetcher"] = (url) =>
			String(url).endsWith("/api/status")
				? Promise.resolve(Response.json({ gameVersion: "1.0.0" }))
				: storeAt("1.0.0")();
		const env = {
			...build1.env,
			MOCODB_UPDATE_STATUS_URL: "http://site.test/api/status",
		};
		expect(await update(["extract"], { fetcher }, env)).toMatchObject({
			exitCode: 0,
			result: "up-to-date",
		});
		/* A status answer without a live version is a failure, never "waiting". */
		const unreadable = await update(
			["extract"],
			{ fetcher: storeAt("1.0.0") },
			env
		);
		expect(unreadable).toMatchObject({ exitCode: 1, result: "failed" });
		expect(unreadable.error).toContain("http://site.test/api/status");
	});

	test("waits when the store has a newer version", async () => {
		const summary = await update(["extract"], { fetcher: storeAt("1.1.0") });
		expect(summary).toMatchObject({ exitCode: 10, result: "waiting" });
	});
});

describe("a game file that tripped a brake or failed", () => {
	test("is not unpacked again, and the skip is reported once", async () => {
		const file = gameFile(box.inbox, "1.5.0.1");
		const deps = { fetcher: storeAt("1.5.0") };
		const tripped = await update(["run"], deps);
		expect(tripped).toMatchObject({ exitCode: 12, result: "brake-tripped" });
		expect(existsSync(file)).toBe(true);
		const skipped = await update(["run"], deps);
		expect(skipped).toMatchObject({
			exitCode: 12,
			gameVersion: "1.5.0",
			notify: true,
			result: "brake-tripped",
		});
		expect(skipped.note).toContain("is not processed again");
		expect(stepNames(skipped)).toEqual(["check"]);
		expect((await update(["run"], deps)).notify).toBe(false);
		const accepted = await update(
			["run", "--accept", "record-drop", "--dry-run"],
			deps
		);
		expect(stepNames(accepted)).toContain("verify");
		rmSync(file);
	});

	test("a failure in extract is remembered too, --force tries again", async () => {
		const calls: string[] = [];
		const failing: UpdateDeps["extractData"] = (path) => {
			calls.push(path);
			return Promise.reject(new Error("unknown table format"));
		};
		const file = gameFile(box.inbox, "1.5.1.1");
		const deps = { extractData: failing, fetcher: storeAt("1.5.1") };
		expect(await update(["run"], deps)).toMatchObject({ result: "failed" });
		const again = await update(["run"], deps);
		expect(again).toMatchObject({
			error: "unknown table format",
			result: "failed",
		});
		expect(calls).toHaveLength(1);
		await update(["run"], { ...deps, extractData: fakeExtract });
		expect(calls).toHaveLength(1);
		const forced = await update(["run", "--force", "--dry-run"], deps);
		expect(forced.error).toBe("unknown table format");
		expect(calls).toHaveLength(2);
		rmSync(file);
	});
});

describe("notifications", () => {
	test("a download that keeps failing is reported once for its version", async () => {
		const failing: FetchSource = {
			fetch: () =>
				Promise.resolve({
					error: "server answered 503",
					hard: false,
					ok: false,
				}),
			name: "fake",
		};
		const deps = { fetcher: storeAt("1.6.0"), fetchSource: failing };
		const runs = [
			await update(["run"], deps),
			await update(["run"], deps),
			await update(["run"], deps),
			await update(["check"], deps),
		];
		expect(runs.map((run) => run.notify)).toEqual([true, false, false, false]);
		expect(runs.map((run) => run.fetch?.result)).toEqual([
			"failed",
			"failed",
			"gave-up",
			undefined,
		]);
	});

	test("a rejected download is not followed by a second report", async () => {
		const calls: string[] = [];
		const other = readFileSync(fixture("fixture-cert.der"));
		const rejected = await update(["run"], {
			fetcher: storeAt("1.7.0"),
			fetchSource: downloads("1.7.0.1", calls, other),
		});
		expect(rejected).toMatchObject({ notify: true, result: "rejected" });
		const waiting = await update(["run"], {
			fetcher: storeAt("1.7.0"),
			fetchSource: downloads("1.7.0.1", calls),
		});
		expect(waiting).toMatchObject({ notify: false, result: "waiting" });
		expect(calls).toEqual(["1.7.0"]);
	});
});

describe("a mirror behind the store", () => {
	test("a download of an older version is deleted and downloaded again next run", async () => {
		const calls: string[] = [];
		const deps = {
			fetcher: storeAt("1.8.0"),
			fetchSource: downloads("1.7.5.1", calls),
		};
		const first = await update(["run"], deps);
		expect(first).toMatchObject({ result: "rejected", storeVersion: "1.8.0" });
		expect(first.note).toContain("mirror not updated yet");
		expect(readdirSync(join(box.inbox, "rejected"))).not.toContain(
			"mo.co-1.7.5.1.apk"
		);
		const state = await UpdateStateModel.findOne().lean();
		expect(
			state?.fetches.find((attempt) => attempt.version === "1.8.0")
		).toMatchObject({ failedRuns: 0, result: "failed" });
		await update(["run"], deps);
		expect(calls).toEqual(["1.8.0", "1.8.0"]);
	});
});
