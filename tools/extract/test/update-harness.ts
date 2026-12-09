import { createHash } from "node:crypto";
import {
	cpSync,
	createReadStream,
	mkdirSync,
	readFileSync,
	statSync,
} from "node:fs";
import { basename, join } from "node:path";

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
import { gameVersionOf, readFingerprint, sha256File } from "../src/extract";
import type { UpdateDeps } from "../src/update/context";
import type { ExtractData } from "../src/update/extract-step";
import { systemLockDeps } from "../src/update/lock";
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
 * Shared setup of the update.ts command tests: the store page, the
 * download, the clock and the extraction are injected, and the game files
 * are tiny APKs signed with a test certificate.
 */

/** Only for the summary's database description; the tests connect themselves. */
export const DATABASE_URL = "mongodb://127.0.0.1:27019/update_commands";
export const LATER = new Date(Date.now() + 10 * 60 * 1000);
const SIGNER = readFileSync(fixture("update-signer.der"));
export const PIN: SignerPin = {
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

/** A tiny APK holding only fingerprint.json, signed with `certificate`. */
export const gameFile = (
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
export const fakeExtract: ExtractData = async (file, dataDir, { apksDir }) => {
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
