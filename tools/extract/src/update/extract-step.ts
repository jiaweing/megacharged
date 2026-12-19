import { rmSync } from "node:fs";
import { basename, extname, join } from "node:path";

import type { UpdateBundle } from "@mocodb/game-data/update";

import { type SignerPin, signerProblems } from "../apk-signature";
import { BUNDLE_EXTENSIONS, openApkSource } from "../apk-source";
import { extractArt } from "../art/extract-art";
import {
	type ApkReport,
	type ExtractManifest,
	extractRelease,
	gameVersionOf,
	type InputReport,
	inputReport,
	readFingerprint,
	reportApk,
} from "../extract";
import { ExtractedData } from "../import/load";
import type { StepRecorder } from "./measure";
import { type ModelTools, runModelSteps } from "./model-steps";
import { UpdateFailure } from "./outcome";

/**
 * The extract half of the job, the same code as run.ts and art.ts: verify
 * the v2 or v3 signature of every APK (apk-verify.ts) and the bundle's own
 * version first, then extract the data and draw the art. The data steps
 * read the APKs that passed the gate, and the APKs they read are compared
 * with the gate's again afterwards. The unpacked APKs are removed at the
 * end; only the data and the art stay.
 */

export interface DataOptions {
	apksDir: string;
	astcenc: string;
	/** The game file as the gate saw it, for the manifest. */
	input: InputReport;
	log: (line: string) => void;
	/** Tools of the models and still steps; none: no models and stills. */
	modelTools?: ModelTools;
	steps: StepRecorder;
}

/**
 * Extracts the data and draws the art from `apks`: the folder of verified
 * APKs of a bundle, or the APK or APK folder that was given itself.
 */
export type ExtractData = (
	apks: string,
	dataDir: string,
	options: DataOptions
) => Promise<ExtractManifest>;

export interface ExtractOptions {
	astcenc: string;
	/** The version the bundle must hold (the store version); any when forced. */
	expected?: string;
	/** The data and art step; the tests give a small made-up game here. */
	extractData?: ExtractData;
	log: (line: string) => void;
	/** Tools of the models and still steps (model-steps.ts), when the host has them. */
	modelTools?: ModelTools;
	pin: SignerPin;
	source: UpdateBundle["source"];
	steps: StepRecorder;
}

export interface ExtractedBundle {
	bundle: UpdateBundle;
	manifest: ExtractManifest;
}

const APKS_DIR = "_apks";

/** What the gate saw: the game file, its version and every APK it verified. */
interface Verified {
	apks: ApkReport[];
	input: InputReport;
	version: string;
}

async function checkBundle(
	file: string,
	apksDir: string,
	options: ExtractOptions
): Promise<Verified> {
	const input = await inputReport(file);
	const source = await openApkSource(file, apksDir);
	try {
		const apks: ApkReport[] = [];
		for (const apk of source.apks) {
			// biome-ignore lint/performance/noAwaitInLoops: each APK is read whole, one at a time
			apks.push(await reportApk(apk));
		}
		const problems = [
			...apks.flatMap((apk) =>
				(apk.signatureProblems ?? []).map(
					(problem) => `${apk.label}: ${problem}`
				)
			),
			...signerProblems(apks, options.pin),
		];
		if (problems.length > 0) {
			throw new UpdateFailure(
				"rejected",
				`signature check failed: ${problems.join("; ")}`
			);
		}
		const version = gameVersionOf(readFingerprint(source).version);
		if (options.expected && version !== options.expected) {
			throw new UpdateFailure(
				"rejected",
				`the game file holds ${version}, the store has ${options.expected}`
			);
		}
		return { apks, input, version };
	} finally {
		source.close();
	}
}

/** True for an error of this host (disk, rights), not of the file. */
const hostError = (error: unknown): boolean =>
	error instanceof Error &&
	typeof (error as NodeJS.ErrnoException).syscall === "string";

/**
 * Signature and version gate; nothing of the game is parsed before it
 * passes. A file the gate cannot read at all (a broken zip, a broken
 * signing block, sizes over the limits) is rejected like one that fails
 * it, so it leaves the inbox and is not tried again every run. An error of
 * the host itself (a full disk) stays a failure.
 */
async function verifyBundle(
	file: string,
	apksDir: string,
	options: ExtractOptions
): Promise<Verified> {
	try {
		return await checkBundle(file, apksDir, options);
	} catch (error) {
		if (error instanceof UpdateFailure || hostError(error)) {
			throw error;
		}
		// biome-ignore lint/style/useErrorCause: the cause is passed in the options, the third argument of UpdateFailure
		throw new UpdateFailure(
			"rejected",
			`the game file cannot be checked: ${(error as Error).message}`,
			{ cause: error }
		);
	}
}

const apkKey = (apk: ApkReport): string =>
	`${apk.label} ${apk.size} ${apk.sha256}`;

/** True when the data steps read exactly the APKs the gate verified. */
const sameApks = (read: ApkReport[], verified: ApkReport[]): boolean =>
	read.length === verified.length &&
	read.map(apkKey).sort().join("\n") === verified.map(apkKey).sort().join("\n");

/**
 * The steps "extract" and "art", the same functions as run.ts and art.ts,
 * then "models" and "stills" when the host has their tools.
 */
export async function extractDataAndArt(
	apks: string,
	dataDir: string,
	{ apksDir, astcenc, input, log, modelTools, steps }: DataOptions
): Promise<ExtractManifest> {
	const manifest = await steps.run("extract", () =>
		extractRelease(apks, dataDir, input)
	);
	const source = await openApkSource(apks, apksDir);
	try {
		await steps.run("art", () =>
			extractArt(source, new ExtractedData(dataDir), astcenc, log)
		);
		if (modelTools) {
			await runModelSteps(source, dataDir, {
				astcenc,
				log,
				steps,
				tools: modelTools,
			});
		}
	} finally {
		source.close();
	}
	return manifest;
}

export async function extractBundle(
	file: string,
	dataDir: string,
	options: ExtractOptions
): Promise<ExtractedBundle> {
	const {
		astcenc,
		extractData = extractDataAndArt,
		log,
		modelTools,
		steps,
	} = options;
	const apksDir = join(dataDir, APKS_DIR);
	const verified = await steps.run("verify", () =>
		verifyBundle(file, apksDir, options)
	);
	log(`signature and version ${verified.version} checked`);
	/* A bundle is not opened again: the data steps read its verified APKs. */
	const bundled = BUNDLE_EXTENSIONS.has(extname(file).toLowerCase());
	const manifest = await extractData(bundled ? apksDir : file, dataDir, {
		apksDir,
		astcenc,
		input: verified.input,
		log,
		modelTools,
		steps,
	});
	rmSync(apksDir, { force: true, recursive: true });
	if (!sameApks(manifest.apks, verified.apks)) {
		throw new UpdateFailure(
			"rejected",
			"the APKs that were read are not the ones that passed the signature check"
		);
	}
	return {
		bundle: {
			file: basename(file),
			sha256: verified.input.sha256,
			size: verified.input.size,
			source: options.source,
			version: manifest.gameVersion,
		},
		manifest,
	};
}
