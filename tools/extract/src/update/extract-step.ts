import { rmSync } from "node:fs";
import { basename, join } from "node:path";

import type { UpdateBundle } from "@mocodb/game-data/update";

import {
	readSigningCertificates,
	type SignerPin,
	signerProblems,
} from "../apk-signature";
import { openApkSource } from "../apk-source";
import { extractArt } from "../art/extract-art";
import {
	type ExtractManifest,
	extractRelease,
	gameVersionOf,
	readFingerprint,
} from "../extract";
import { ExtractedData } from "../import/load";
import type { StepRecorder } from "./measure";
import { type ModelTools, runModelSteps } from "./model-steps";
import { UpdateFailure } from "./outcome";

/**
 * The extract half of the job, the same code as run.ts and art.ts: check
 * the signature of every APK and the bundle's own version first, then
 * extract the data and draw the art. The unpacked APKs are removed at the
 * end; only the data and the art stay.
 */

export interface DataOptions {
	apksDir: string;
	astcenc: string;
	log: (line: string) => void;
	/** Tools of the models and still steps; none: no models and stills. */
	modelTools?: ModelTools;
	steps: StepRecorder;
}

/** Extracts the data and draws the art of a verified game file. */
export type ExtractData = (
	file: string,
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

/** Signature and version gate; nothing of the game is parsed before it passes. */
async function verifyBundle(
	file: string,
	apksDir: string,
	options: ExtractOptions
): Promise<string> {
	const source = await openApkSource(file, apksDir);
	try {
		const problems = signerProblems(
			source.apks.map(({ label, zip }) => ({
				certificates: readSigningCertificates(zip),
				label,
			})),
			options.pin
		);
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
		return version;
	} finally {
		source.close();
	}
}

/**
 * The steps "extract" and "art", the same functions as run.ts and art.ts,
 * then "models" and "stills" when the host has their tools.
 */
export async function extractDataAndArt(
	file: string,
	dataDir: string,
	{ apksDir, astcenc, log, modelTools, steps }: DataOptions
): Promise<ExtractManifest> {
	const manifest = await steps.run("extract", () =>
		extractRelease(file, dataDir)
	);
	const source = await openApkSource(file, apksDir);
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
	const version = await steps.run("verify", () =>
		verifyBundle(file, apksDir, options)
	);
	log(`signature and version ${version} checked`);
	const manifest = await extractData(file, dataDir, {
		apksDir,
		astcenc,
		log,
		modelTools,
		steps,
	});
	rmSync(apksDir, { force: true, recursive: true });
	return {
		bundle: {
			file: basename(file),
			sha256: manifest.input.sha256,
			size: manifest.input.size,
			source: options.source,
			version: manifest.gameVersion,
		},
		manifest,
	};
}
