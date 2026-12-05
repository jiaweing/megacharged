import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
	cpSync,
	createReadStream,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";

import { latestVersion } from "@mocodb/db/game-queries";
import {
	GameEntityModel,
	GameVersionModel,
	MapImageModel,
	UiArtModel,
	UpdateRunModel,
	UpdateStateModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { UpdateSummary } from "@mocodb/game-data/update";

import type { SignerPin } from "../src/apk-signature";
import { openApkSource } from "../src/apk-source";
import { gameVersionOf, readFingerprint, sha256File } from "../src/extract";
import type { UpdateDeps } from "../src/update/context";
import type { ExtractData } from "../src/update/extract-step";
import { LOCK_FILE, systemLockDeps } from "../src/update/lock";
import { runUpdate } from "../src/update/runner";
import type { FetchSource } from "../src/update/sources";
import {
	buildSigningBlock,
	buildZip,
	fixture,
	tempDir,
	writeTemp,
} from "./helpers";
import { writeGame } from "./update-fixtures";

/*
 * The commands of update.ts end to end on a throwaway database, with the
 * store page, the download, the clock and the extraction injected. The
 * game files are tiny APKs signed with a test certificate.
 */

let database: TestDatabase | undefined;
const DATABASE_URL = "mongodb://127.0.0.1:27019/update_commands";
const LATER = new Date(Date.now() + 10 * 60 * 1000);
const SIGNER = readFileSync(fixture("update-signer.der"));
const PIN: SignerPin = {
	country: "XX",
	organization: "mocodb test",
	sha256: (
		createHash("sha256")
			.update(SIGNER)
			.digest("hex")
			.toUpperCase()
			.match(/../g) ?? []
	).join(":"),
};
const WEAPONS = ["Sword", "Bow", "Staff", "Axe", "Lance"];
const GAMES: Record<string, string[]> = {
	"1.0.0": WEAPONS,
	"1.1.0": [...WEAPONS, "Hammer"],
};

const page = (version: string) =>
	`<html><script>AF_initDataCallback({data:[null,[["Mo.Co"],[[["${version}"]]],[["8.0"],"and up"]]]});</script></html>`;
const storeAt = (version: string) => () =>
	Promise.resolve(new Response(page(version)));

/** A tiny APK holding only fingerprint.json, signed with `certificate`. */
const gameFile = (
	dir: string,
	contentVersion: string,
	certificate: Uint8Array = SIGNER
): string => {
	mkdirSync(dir, { recursive: true });
	return writeTemp(
		dir,
		`mo.co-${contentVersion}.apk`,
		buildZip(
			[
				{
					data: new TextEncoder().encode(
						JSON.stringify({ sha: "fixture", version: contentVersion })
					),
					name: "assets/fingerprint.json",
				},
			],
			buildSigningBlock(certificate)
		)
	);
};

/** Stands in for extractRelease and the art step: the made-up game of the file's version. */
const fakeExtract: ExtractData = async (file, dataDir, { apksDir }) => {
	const source = await openApkSource(file, apksDir);
	const contentVersion = readFingerprint(source).version;
	source.close();
	const gameVersion = gameVersionOf(contentVersion);
	cpSync(writeGame(gameVersion, GAMES[gameVersion] ?? WEAPONS), dataDir, {
		recursive: true,
	});
	const manifest = JSON.parse(
		readFileSync(join(dataDir, "manifest.json"), "utf8")
	);
	return {
		...manifest,
		apks: [{ certificates: [], label: basename(file), sha256: "", size: 0 }],
		input: {
			file: basename(file),
			sha256: await sha256File(file),
			size: statSync(file).size,
		},
	};
};

const noDownload: FetchSource = {
	fetch: () => Promise.reject(new Error("no download in this test")),
	name: "none",
};

const deps = (over: Partial<UpdateDeps> = {}): UpdateDeps => ({
	connect: () => Promise.resolve(),
	disconnect: () => Promise.resolve(),
	extractData: fakeExtract,
	fetcher: storeAt("1.0.0"),
	fetchSource: noDownload,
	freeBytes: () => 100 * 1024 ** 3,
	lockDeps: systemLockDeps,
	log: () => undefined,
	now: () => LATER,
	signerPin: PIN,
	stdin: () => createReadStream(fixture("table.csv")),
	...over,
});

interface Folders {
	env: Record<string, string>;
	inbox: string;
	work: string;
}

const folders = (withDatabase = true): Folders => {
	const root = tempDir();
	const inbox = join(root, "inbox");
	const work = join(root, "work");
	return {
		env: {
			ART_DIR: join(root, "art"),
			ASTCENC: join(root, "astcenc"),
			...(withDatabase ? { DATABASE_URL } : {}),
			MOCODB_UPDATE_INBOX: inbox,
			MOCODB_UPDATE_WORK_DIR: work,
		},
		inbox,
		work,
	};
};

/** The art folder and database are shared, as on the box. */
const box = folders();

const update = (
	argv: string[],
	over: Partial<UpdateDeps> = {},
	env: Record<string, string> = box.env
): Promise<UpdateSummary> => runUpdate(argv, env, deps(over));

beforeAll(async () => {
	database = await connectTestDatabase("update_commands");
	await Promise.all(
		[
			GameEntityModel,
			GameVersionModel,
			MapImageModel,
			UiArtModel,
			UpdateRunModel,
			UpdateStateModel,
		].map((m) => m.init())
	);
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
		const file = gameFile(
			box.inbox,
			"1.2.0.1",
			readFileSync(fixture("fixture-cert.der"))
		);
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

	test("a file of another version than the store's is rejected", async () => {
		gameFile(box.inbox, "1.1.5.1");
		const summary = await update(["run"], { fetcher: storeAt("1.2.0") });
		expect(summary.result).toBe("rejected");
		expect(summary.error).toContain("holds 1.1.5, the store has 1.2.0");
	});

	test("waits when the download fails, and gives the version up once", async () => {
		const failing: FetchSource = {
			fetch: () =>
				Promise.resolve({ error: "bot check page", hard: true, ok: false }),
			name: "fake",
		};
		const first = await update(["run"], {
			fetcher: storeAt("1.2.0"),
			fetchSource: failing,
		});
		expect(first).toMatchObject({
			exitCode: 10,
			fetch: { result: "gave-up" },
			notify: true,
			result: "waiting",
			waitingFor: "1.2.0",
		});
		const again = await update(["run"], { fetcher: storeAt("1.2.0") });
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
