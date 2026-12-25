import { describe, expect, test } from "bun:test";
import { compareVersions } from "@mocodb/game-data/versions";

import { parseConfig } from "../src/update/config";
import { describeDatabase } from "../src/update/database";
import { StepRecorder } from "../src/update/measure";
import {
	EXIT,
	exitCodeFor,
	resultOf,
	UpdateFailure,
} from "../src/update/outcome";
import {
	afterCheck,
	afterImport,
	afterRun,
	emptyState,
	isNewer,
	notice,
} from "../src/update/state";
import {
	fetchStoreVersion,
	isVersionString,
	parseStoreVersion,
} from "../src/update/store-version";

/*
 * Pure parts of the update job. The store page fixture is a hand-written
 * snippet in the shape of the real page, never a saved Google page.
 */

const PAGE = `<html><script>AF_initDataCallback({data:[null,[["Mo.Co"],[[["14.4.0"]]],[["8.0"],"and up"]]]});</script></html>`;

describe("store version", () => {
	test("reads the version from the page", () => {
		expect(parseStoreVersion(PAGE)).toBe("14.4.0");
	});

	test("reads the version next to the API levels and ignores other apps' versions", () => {
		const details = `<html><script>AF_initDataCallback({data:[null,null,[[["14.4.0"]],[[[36]],[[[29,"10"]]]]],null]});</script>`;
		const otherApps = `[["sig","AbCd"]]],"9.3.6",null,[[["vaf_games_offline_v1",[2]]]]</html>`;
		expect(parseStoreVersion(`${details}${otherApps}`)).toBe("14.4.0");
		expect(parseStoreVersion(`${PAGE}${details}`)).toBe("14.4.0");
		expect(() => parseStoreVersion(otherApps)).toThrow("no version");
		expect(() =>
			parseStoreVersion(`${PAGE}${details.replace("14.4.0", "14.5.0")}`)
		).toThrow("several versions");
	});

	test("a page without the version is a failed check, never 'no new version'", () => {
		expect(() => parseStoreVersion("<html>sign in</html>")).toThrow(
			"no version"
		);
		try {
			parseStoreVersion("");
		} catch (error) {
			expect(resultOf(error)).toBe("check-failed");
		}
	});

	test("two different versions on the page are refused", () => {
		expect(() => parseStoreVersion(`${PAGE} [[["14.5.0"]]]`)).toThrow(
			"several versions"
		);
		expect(parseStoreVersion(`${PAGE} [[["14.4.0"]]]`)).toBe("14.4.0");
	});

	test("accepts only digits and dots", () => {
		expect(isVersionString("14.4.0")).toBe(true);
		expect(isVersionString("14")).toBe(false);
		expect(isVersionString("14.4.0-beta")).toBe(false);
		expect(isVersionString("14.4.x")).toBe(false);
		expect(() => parseStoreVersion('[[["Varies with device"]]]')).toThrow();
	});

	test("an error answer or a network error is a failed check", async () => {
		const answer = (status: number) => () =>
			Promise.resolve(new Response("nope", { status }));
		await expect(fetchStoreVersion(answer(503))).rejects.toThrow("503");
		await expect(
			fetchStoreVersion(() => Promise.reject(new Error("offline")))
		).rejects.toThrow("offline");
		expect(
			await fetchStoreVersion(() => Promise.resolve(new Response(PAGE)))
		).toBe("14.4.0");
	});
});

describe("version compare", () => {
	test("compares by number, not as text", () => {
		expect(compareVersions("14.10.0", "14.9.0")).toBeGreaterThan(0);
		expect(compareVersions("14.4", "14.4.0")).toBe(0);
		expect(isNewer("14.5.0", "14.4.0")).toBe(true);
		expect(isNewer("14.4.0", "14.4.0")).toBe(false);
		expect(isNewer("14.3.0", "14.4.0")).toBe(false);
		expect(isNewer("14.4.0", undefined)).toBe(true);
	});
});

describe("state transitions", () => {
	const now = new Date("2026-12-05T06:00:00Z");

	test("a newer store version is waited for; an equal one is not", () => {
		const waiting = afterCheck(emptyState(), "14.5.0", "14.4.0", now);
		expect(waiting).toMatchObject({
			checkedAt: now,
			storeVersion: "14.5.0",
			waitingFor: "14.5.0",
		});
		expect(afterCheck(waiting, "14.4.0", "14.4.0", now).waitingFor).toBe(
			undefined
		);
	});

	test("an import ends the wait for its version and older ones", () => {
		const waiting = { ...emptyState(), waitingFor: "14.5.0" };
		expect(afterImport(waiting, "14.5.0").waitingFor).toBeUndefined();
		expect(afterImport(waiting, "14.4.0").waitingFor).toBe("14.5.0");
	});

	test("an event is reported once per version", () => {
		const first = notice(emptyState(), "waiting", "14.5.0");
		expect(first.notify).toBe(true);
		const second = notice(first.state, "waiting", "14.5.0");
		expect(second.notify).toBe(false);
		expect(notice(second.state, "waiting", "14.6.0").notify).toBe(true);
		expect(notice(second.state, "rejected", "14.5.0").notify).toBe(true);
	});

	test("remembers at most 50 reported events", () => {
		let state = emptyState();
		for (let i = 0; i < 60; i += 1) {
			({ state } = notice(state, "waiting", `1.${i}`));
		}
		expect(state.notified).toHaveLength(50);
		expect(state.notified[0]).toBe("waiting:1.10");
	});

	test("records the last result", () => {
		expect(afterRun(emptyState(), "identical", now)).toMatchObject({
			lastResult: "identical",
			lastRunAt: now,
		});
	});
});

describe("exit codes", () => {
	test("each result has its documented code", () => {
		expect(exitCodeFor("up-to-date")).toBe(0);
		expect(exitCodeFor("imported")).toBe(0);
		expect(exitCodeFor("identical")).toBe(0);
		expect(exitCodeFor("waiting")).toBe(EXIT.waiting);
		expect(exitCodeFor("check-failed")).toBe(EXIT.checkFailed);
		expect(exitCodeFor("brake-tripped")).toBe(EXIT.brakeTripped);
		expect(exitCodeFor("refused")).toBe(EXIT.refused);
		expect(exitCodeFor("rejected")).toBe(EXIT.failed);
		expect(exitCodeFor("failed")).toBe(EXIT.failed);
		expect(new Set(Object.values(EXIT)).size).toBe(6);
	});

	test("an unknown error counts as a failure", () => {
		expect(resultOf(new Error("boom"))).toBe("failed");
		expect(resultOf(new UpdateFailure("refused", "no"))).toBe("refused");
	});
});

describe("configuration", () => {
	const env = { DATABASE_URL: "mongodb://u:p@mongo:27017/mocodb" };

	test("reads flags and the environment with their defaults", () => {
		const config = parseConfig(
			["run", "--force", "--dry-run", "--accept", "record-drop"],
			env
		);
		expect(config).toMatchObject({
			accept: ["record-drop"],
			command: "run",
			dryRun: true,
			force: true,
			newRecords: "gate",
		});
		expect(config.minFreeBytes).toBe(10 * 1024 ** 3);
		expect(config.maxTarballBytes).toBe(512 * 1024 ** 2);
		expect(config.maxBundleBytes).toBe(8 * 1024 ** 3);
	});

	test("takes the settings Infra tunes", () => {
		const config = parseConfig(["check"], {
			MOCODB_UPDATE_MAX_BUNDLE_GB: "5",
			MOCODB_UPDATE_MIN_FREE_GB: "6",
			MOCODB_UPDATE_NEW_RECORDS: "hold",
		});
		expect(config.maxBundleBytes).toBe(5 * 1024 ** 3);
		expect(config.minFreeBytes).toBe(6 * 1024 ** 3);
		expect(config.newRecords).toBe("hold");
		expect(() =>
			parseConfig(["check"], { MOCODB_UPDATE_NEW_RECORDS: "open" })
		).toThrow("gate or hold");
		expect(() =>
			parseConfig(["check"], { MOCODB_UPDATE_MIN_FREE_GB: "lots" })
		).toThrow("positive number");
	});

	test("refuses unknown commands, flags, brakes and hashes", () => {
		expect(() => parseConfig(["deploy"], env)).toThrow("unknown command");
		expect(() => parseConfig(["check", "--force"], env)).toThrow(
			"does not take --force"
		);
		expect(() => parseConfig(["run", "--accept", "all"], env)).toThrow(
			"unknown brake"
		);
		expect(() =>
			parseConfig(["import", "--from", "a.tar.gz", "--sha256", "ABC"], env)
		).toThrow("64 lower-case hex");
		expect(() => parseConfig(["import", "--stdin"], env)).toThrow(
			"--from <tarball> or --stdin"
		);
	});

	test("forced-import takes no arguments at all", () => {
		expect(parseConfig(["forced-import"], env).command).toBe("forced-import");
		try {
			parseConfig(["forced-import", "--from", "/etc/passwd"], env);
			throw new Error("not refused");
		} catch (error) {
			expect(resultOf(error)).toBe("refused");
		}
	});
});

describe("database description", () => {
	test("shows host and database name only", () => {
		expect(
			describeDatabase(
				"mongodb://user:secret@mongo:27017/mocodb?authSource=mocodb"
			)
		).toBe("mongo:27017/mocodb");
		expect(describeDatabase("mongodb+srv://a:b@cluster.example.net/x")).toBe(
			"cluster.example.net/x"
		);
		expect(describeDatabase("mongodb://127.0.0.1:27019")).toBe(
			"127.0.0.1:27019/test"
		);
	});

	test("shows nothing of a password that is not percent-encoded", () => {
		for (const password of ["se@cret", "se/cret", "se:cret", "s/e@c:r@et"]) {
			expect(
				describeDatabase(`mongodb://user:${password}@mongo:27017/mocodb`)
			).toBe("mongo:27017/mocodb");
		}
	});
});

describe("step measurements", () => {
	test("records each step's time and memory peak, also when it fails", async () => {
		const steps = new StepRecorder();
		expect(await steps.run("build", () => new Array(1000).fill(1).length)).toBe(
			1000
		);
		await expect(
			steps.run("import", () => Promise.reject(new Error("boom")))
		).rejects.toThrow("boom");
		expect(steps.steps.map((step) => step.name)).toEqual(["build", "import"]);
		for (const step of steps.steps) {
			expect(step.seconds).toBeGreaterThanOrEqual(0);
			expect(step.peakRssMb).toBeGreaterThan(0);
			expect(step.childPeakRssMb).toBeUndefined();
		}
	});
});
