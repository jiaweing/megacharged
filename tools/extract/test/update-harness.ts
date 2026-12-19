import { cpSync, createReadStream, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
	GameEntityModel,
	GameVersionModel,
	MapImageModel,
	UiArtModel,
	UpdateRunModel,
	UpdateStateModel,
} from "@mocodb/db/models/game.model";
import type { UpdateSummary } from "@mocodb/game-data/update";

import type { SignerPin } from "../src/apk-signature";
import { openApkSource } from "../src/apk-source";
import {
	type ApkReport,
	gameVersionOf,
	readFingerprint,
	reportApk,
} from "../src/extract";
import type { UpdateDeps } from "../src/update/context";
import type { ExtractData } from "../src/update/extract-step";
import { systemLockDeps } from "../src/update/lock";
import { runUpdate } from "../src/update/runner";
import type { FetchSource } from "../src/update/sources";
import { makeSigner, signApk, type TestSigner } from "./apk-signer";
import { buildZip, fixture, tempDir, writeTemp } from "./helpers";
import { writeGame } from "./update-fixtures";

/*
 * Shared setup of the update.ts command tests: the store page, the
 * download, the clock and the extraction are injected, and the game files
 * are tiny APKs signed (APK Signature Scheme v2) with a key made for the
 * test run.
 */

/** Only for the summary's database description; the tests connect themselves. */
export const DATABASE_URL = "mongodb://127.0.0.1:27019/update_commands";
export const LATER = new Date(Date.now() + 10 * 60 * 1000);
/* RSA with PKCS #1 padding signs the same file the same way every time. */
const SIGNER = makeSigner("rsa");
/** A key and certificate that are not the pinned ones. */
export const OTHER_SIGNER = makeSigner("rsa", "XX", "someone else");
export const PIN: SignerPin = {
	country: "XX",
	organization: "mocodb test",
	sha256: SIGNER.sha256,
};
export const WEAPONS = ["Sword", "Bow", "Staff", "Axe", "Lance"];
/** Weapons of each made-up game version; others get WEAPONS. */
export const GAMES: Record<string, string[]> = {
	"1.0.0": WEAPONS,
	"1.1.0": [...WEAPONS, "Hammer"],
	/* Shrinks below 70% of the live version: trips record-drop. */
	"1.5.0": ["Sword"],
};

const page = (version: string) =>
	`<html><script>AF_initDataCallback({data:[null,[["Mo.Co"],[[["${version}"]]],[["8.0"],"and up"]]]});</script></html>`;
export const storeAt = (version: string) => () =>
	Promise.resolve(new Response(page(version)));

/** A tiny APK holding only fingerprint.json, signed by `signer`. */
export const gameFile = (
	dir: string,
	contentVersion: string,
	signer: TestSigner = SIGNER
): string => {
	mkdirSync(dir, { recursive: true });
	return writeTemp(
		dir,
		`mo.co-${contentVersion}.apk`,
		signApk(
			buildZip([
				{
					data: new TextEncoder().encode(
						JSON.stringify({ sha: "fixture", version: contentVersion })
					),
					name: "assets/fingerprint.json",
				},
			]),
			signer
		)
	);
};

/** Stands in for extractRelease and the art step: the made-up game of the file's version. */
export const fakeExtract: ExtractData = async (
	file,
	dataDir,
	{ apksDir, input }
) => {
	const source = await openApkSource(file, apksDir);
	const contentVersion = readFingerprint(source).version;
	const apks: ApkReport[] = [];
	for (const apk of source.apks) {
		// biome-ignore lint/performance/noAwaitInLoops: one tiny test APK
		apks.push(await reportApk(apk));
	}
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
		apks,
		input,
	};
};

export const noDownload: FetchSource = {
	fetch: () => Promise.reject(new Error("no download in this test")),
	name: "none",
};

export const testDeps = (over: Partial<UpdateDeps> = {}): UpdateDeps => ({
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

export interface Folders {
	env: Record<string, string>;
	inbox: string;
	work: string;
}

export const folders = (withDatabase = true): Folders => {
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

/** Runs one command with the test deps and `env`. */
export const updateWith =
	(env: Record<string, string>) =>
	(
		argv: string[],
		over: Partial<UpdateDeps> = {},
		otherEnv: Record<string, string> = env
	): Promise<UpdateSummary> =>
		runUpdate(argv, otherEnv, testDeps(over));

/** Creates the collections and indexes the commands use. */
export const initModels = () =>
	Promise.all(
		[
			GameEntityModel,
			GameVersionModel,
			MapImageModel,
			UiArtModel,
			UpdateRunModel,
			UpdateStateModel,
		].map((m) => m.init())
	);
