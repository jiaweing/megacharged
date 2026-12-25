import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
	createReadStream,
	existsSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";

import { latestVersion } from "@mocodb/db/game-queries";
import { UpdateRunModel, UpdateStateModel } from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { FetchAttempt, UpdateSummary } from "@mocodb/game-data/update";

import { STILLS_CACHE_DIR } from "../src/stills/manifest";
import type { DataOptions } from "../src/update/extract-step";
import { KILLED_RUN } from "../src/update/game-file";
import { LOCK_FILE, systemLockDeps } from "../src/update/lock";
import type { FetchSource } from "../src/update/sources";
import { tempDir } from "./helpers";
import {
	fakeExtract,
	folders,
	gameFile,
	initModels,
	OTHER_SIGNER,
	storeAt,
	updateWith,
} from "./update-harness";

/*
 * The commands of update.ts end to end on a throwaway database, with the
 * store page, the download, the clock and the extraction injected.
 */

let database: TestDatabase | undefined;

/** The art folder and database are shared, as on the box. */
const box = folders();
const update = updateWith(box.env);

beforeAll(async () => {
	database = await connectTestDatabase("update_commands");
	await initModels();
});

afterAll(async () => {
	await database?.close();
});

describe("check", () => {
	test("a page without a version is a failed check, reported once", async () => {
		const broken = () => Promise.resolve(new Response("<html>sorry</html>"));
		const first = await update(["check"], { fetcher: broken });
		expect(first).toMatchObject({
			database: "127.0.0.1:27019/update_commands",
			exitCode: 11,
			notify: true,
			result: "check-failed",
		});
		expect((await update(["check"], { fetcher: broken })).notify).toBe(false);
	});

	test("a newer store version waits for its game file, reported once", async () => {
		const first = await update(["check"]);
		expect(first).toMatchObject({
			exitCode: 10,
			notify: true,
			result: "waiting",
			storeVersion: "1.0.0",
			waitingFor: "1.0.0",
		});
		expect(first.steps.map((step) => step.name)).toEqual(["check"]);
		expect((await update(["check"])).notify).toBe(false);
		expect(await UpdateRunModel.countDocuments()).toBe(4);
	});
});

describe("two hosts: extract on build-1, import on the box", () => {
	const build1 = folders(false);
	let handover: NonNullable<UpdateSummary["handover"]>;

	test("extract turns the inbox file into a hand-over tarball", async () => {
		const file = gameFile(build1.inbox, "1.0.0.1");
		const summary = await update(["extract"], {}, build1.env);
		expect(summary).toMatchObject({
			exitCode: 0,
			gameVersion: "1.0.0",
			result: "extracted",
			storeVersion: "1.0.0",
		});
		expect(summary.database).toBeUndefined();
		expect(summary.steps.map((step) => step.name)).toEqual([
			"check",
			"verify",
			"handover",
		]);
		expect(existsSync(file)).toBe(false);
		handover = summary.handover as typeof handover;
		expect(existsSync(handover.json)).toBe(true);
		expect(existsSync(join(build1.work, "state.json"))).toBe(true);
		expect(
			readdirSync(build1.work).some((name) => name.startsWith("run-"))
		).toBe(false);
	});

	test("extract hands the models and still tools of the host to the extraction", async () => {
		const host = folders(false);
		gameFile(host.inbox, "1.0.0.1");
		let given: DataOptions["modelTools"];
		const summary = await update(
			["extract"],
			{
				extractData: (file, dataDir, options) => {
					given = options.modelTools;
					return fakeExtract(file, dataDir, options);
				},
			},
			{
				...host.env,
				MOCODB_MODELS_DECODER: "decoder-checkout",
				MOCODB_MODELS_PYTHON: "venv/bin/python",
				MOCODB_STILLS_BROWSER: "chrome-headless-shell",
			}
		);
		expect(summary.result).toBe("extracted");
		expect(given).toEqual({
			browser: resolve("chrome-headless-shell"),
			decoder: {
				dir: resolve("decoder-checkout"),
				python: resolve("venv/bin/python"),
			},
			stillsCache: join(host.work, STILLS_CACHE_DIR),
		});
	});

	test("a wrong SHA-256 is refused before anything is unpacked", async () => {
		const summary = await update([
			"import",
			"--from",
			handover.tarball,
			"--sha256",
			"0".repeat(64),
		]);
		expect(summary).toMatchObject({ exitCode: 13, result: "refused" });
		expect(await latestVersion()).toBeUndefined();
	});

	test("import publishes the version and lists what became visible", async () => {
		const summary = await update([
			"import",
			"--from",
			handover.tarball,
			"--sha256",
			handover.sha256,
		]);
		expect(summary).toMatchObject({
			exitCode: 0,
			gameVersion: "1.0.0",
			notify: true,
			result: "imported",
		});
		expect(summary.newlyVisible).toHaveLength(5);
		expect(summary.steps.map((step) => step.name)).toEqual([
			"unpack",
			"compare",
			"build",
			"import",
		]);
		expect(summary.steps.every((step) => step.peakRssMb > 0)).toBe(true);
		expect(await latestVersion()).toBe("1.0.0");
	});

	test("the same tarball again is identical and writes nothing", async () => {
		const summary = await update([
			"import",
			"--from",
			handover.tarball,
			"--sha256",
			handover.sha256,
		]);
		expect(summary).toMatchObject({
			exitCode: 0,
			note: "identical, nothing written",
			notify: false,
			result: "identical",
		});
	});

	test("import --stdin reads the tarball from stdin, within the size cap", async () => {
		const stdin = () => createReadStream(handover.tarball);
		const args = ["import", "--stdin", "--sha256", handover.sha256];
		expect((await update(args, { stdin })).result).toBe("identical");
		const capped = await update(
			args,
			{ stdin },
			{
				...box.env,
				MOCODB_UPDATE_MAX_TARBALL_MB: "0.001",
			}
		);
		expect(capped).toMatchObject({ exitCode: 13, result: "refused" });
	});

	test("forced-import takes the SHA-256 only from SSH_ORIGINAL_COMMAND", async () => {
		const stdin = () => createReadStream(handover.tarball);
		const good = await update(["forced-import"], {
			sshCommand: handover.sha256,
			stdin,
		});
		expect(good.result).toBe("identical");
		for (const sshCommand of [
			undefined,
			"",
			handover.sha256.toUpperCase(),
			`${handover.sha256} --force`,
			"cat /etc/passwd",
		]) {
			// biome-ignore lint/performance/noAwaitInLoops: one refused run after the other
			const refused = await update(["forced-import"], { sshCommand, stdin });
			expect(refused).toMatchObject({ exitCode: 13, result: "refused" });
		}
		const withArgument = await update(
			["forced-import", "--from", handover.tarball],
			{ sshCommand: handover.sha256, stdin }
		);
		expect(withArgument).toMatchObject({ exitCode: 13, result: "refused" });
	});

	test("forced-import takes only the version the box waits for", async () => {
		expect(
			(await update(["check"], { fetcher: storeAt("1.0.5") })).waitingFor
		).toBe("1.0.5");
		const other = await update(["forced-import"], {
			sshCommand: handover.sha256,
			stdin: () => createReadStream(handover.tarball),
		});
		expect(other).toMatchObject({ exitCode: 13, result: "refused" });
		expect(other.error).toContain("holds 1.0.0, but only 1.0.5");
	});

	test("check is up to date now, and a good run makes failures reportable again", async () => {
		expect(await update(["check"])).toMatchObject({
			exitCode: 0,
			liveVersion: "1.0.0",
			result: "up-to-date",
		});
		const broken = () => Promise.resolve(new Response("", { status: 500 }));
		expect((await update(["check"], { fetcher: broken })).notify).toBe(true);
	});
});

describe("run, the one-host form", () => {
	const apkDir = tempDir();

	test("downloads the newer version into the inbox, imports it, deletes the file", async () => {
		const calls: string[] = [];
		const fetchSource: FetchSource = {
			fetch: (version, inbox) => {
				calls.push(version);
				const file = gameFile(inbox, `${version}.1`);
				writeFileSync(join(apkDir, "copy.apk"), readFileSync(file));
				return Promise.resolve({ file, ok: true });
			},
			name: "fake",
		};
		const summary = await update(["run"], {
			fetcher: storeAt("1.1.0"),
			fetchSource,
		});
		expect(summary).toMatchObject({
			bundle: { source: "inbox", version: "1.1.0" },
			exitCode: 0,
			result: "imported",
		});
		expect(summary.newlyVisible?.map((item) => item.name)).toEqual(["Hammer"]);
		expect(calls).toEqual(["1.1.0"]);
		expect(readdirSync(box.inbox)).toEqual([]);
		expect(await latestVersion()).toBe("1.1.0");
	});

	test("--force --apk processes the current version again and keeps the file", async () => {
		const apk = join(apkDir, "copy.apk");
		const summary = await update(["run", "--force", "--apk", apk]);
		expect(summary).toMatchObject({
			bundle: { source: "apk" },
			exitCode: 0,
			result: "identical",
		});
		expect(summary.storeVersion).toBeUndefined();
		expect(existsSync(apk)).toBe(true);
	});

	test("a file with another signer moves to inbox/rejected with the reason", async () => {
		const file = gameFile(box.inbox, "1.2.0.1", OTHER_SIGNER);
		const summary = await update(["run"], { fetcher: storeAt("1.2.0") });
		expect(summary).toMatchObject({
			exitCode: 1,
			notify: true,
			result: "rejected",
		});
		expect(summary.error).toContain("signer");
		expect(existsSync(file)).toBe(false);
		expect(readdirSync(join(box.inbox, "rejected")).sort()).toEqual([
			"mo.co-1.2.0.1.apk",
			"mo.co-1.2.0.1.apk.reason.txt",
		]);
	});

	test("a file with the pinned signer but changed after signing is rejected", async () => {
		const file = gameFile(box.inbox, "1.2.0.2");
		const bytes = readFileSync(file);
		bytes.write("fixturf", bytes.indexOf("fixture"));
		writeFileSync(file, bytes);
		const summary = await update(["run"], { fetcher: storeAt("1.2.0") });
		expect(summary).toMatchObject({ exitCode: 1, result: "rejected" });
		expect(summary.error).toContain("signed content digest");
		expect(existsSync(file)).toBe(false);
	});

	test("a file of another version than the store's is rejected", async () => {
		gameFile(box.inbox, "1.1.5.1");
		const summary = await update(["run"], { fetcher: storeAt("1.2.0") });
		expect(summary.result).toBe("rejected");
		expect(summary.error).toContain("holds 1.1.5, the store has 1.2.0");
	});

	test("a download saves its attempt first, so a killed run counts", async () => {
		let during: FetchAttempt | undefined;
		let limit = 0;
		const failing: FetchSource = {
			fetch: async (version, _inbox, maxBytes) => {
				limit = maxBytes;
				const state = await UpdateStateModel.findOne().lean();
				during = state?.fetches.find((item) => item.version === version);
				return { error: "503", hard: false, ok: false };
			},
			name: "fake",
		};
		const deps = { fetcher: storeAt("1.2.5"), fetchSource: failing };
		for (const failedRuns of [1, 2]) {
			// biome-ignore lint/performance/noAwaitInLoops: the second run counts on the first one's state
			const summary = await update(["run"], deps);
			expect(during).toMatchObject({ error: KILLED_RUN, failedRuns });
			/* A run that comes back is counted once, with its own error. */
			expect(summary.fetch).toMatchObject({ error: "503", failedRuns });
		}
		expect(limit).toBe(8 * 1024 ** 3);
	});

	test("waits when the download fails, and gives the version up once", async () => {
		const failing: FetchSource = {
			fetch: () =>
				Promise.resolve({ error: "bot check page", hard: true, ok: false }),
			name: "fake",
		};
		const first = await update(["run"], {
			fetcher: storeAt("1.3.0"),
			fetchSource: failing,
		});
		expect(first).toMatchObject({
			exitCode: 10,
			fetch: { result: "gave-up" },
			notify: true,
			result: "waiting",
			waitingFor: "1.3.0",
		});
		const again = await update(["run"], { fetcher: storeAt("1.3.0") });
		expect(again).toMatchObject({ exitCode: 10, notify: false });
	});

	test("a second run while the lock is held fails and leaves the state alone", async () => {
		const before = await UpdateStateModel.findOne().lean();
		writeFileSync(
			join(box.work, LOCK_FILE),
			JSON.stringify({
				command: "run",
				host: systemLockDeps().host,
				pid: process.pid + 1,
				startedAt: new Date().toISOString(),
			})
		);
		const lockDeps = () => ({ ...systemLockDeps(), isAlive: () => true });
		const summary = await update(["run"], { lockDeps });
		expect(summary).toMatchObject({ exitCode: 1, result: "failed" });
		expect(summary.error).toContain("lock");
		expect(await UpdateStateModel.findOne().lean()).toEqual(before);
	});
});
