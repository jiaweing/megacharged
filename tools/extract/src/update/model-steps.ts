import { join } from "node:path";

import type { ApkSource } from "../apk-source";
import { ExtractedData } from "../import/load";
import type { DecoderTool } from "../models/decoder";
import { extractModels } from "../models/extract-models";
import type { ModelManifest } from "../models/manifest";
import { STILLS_CACHE_DIR } from "../stills/manifest";
import { renderStills, type StillRun } from "../stills/render-stills";
import { openStillRenderer, type StillRenderer } from "../stills/still-page";
import type { UpdateConfig } from "./config";
import type { StepRecorder } from "./measure";

/**
 * The models and still steps of the update job, after the art step: the 3D
 * models (the same extractModels as models.ts), then one still per model
 * (the same renderStills as stills.ts). Stills are kept in a cache folder in
 * the job's work folder between runs, so a new game version draws only the
 * models whose file (content hash) changed.
 *
 * Both steps need tools outside this repo, like astcenc: the model decoder
 * (MOCODB_MODELS_DECODER, a checkout of Supercell-Flat-Converter, and
 * MOCODB_MODELS_PYTHON) and a headless Chromium (MOCODB_STILLS_BROWSER).
 * Without them the job runs as before, without models and stills; with
 * only some of them config.ts stops the job at the start, so a half set up
 * host is never mistaken for a finished one.
 */

/** What the models and still steps need from the host. */
export interface ModelTools {
	/** Headless Chromium (chrome-headless-shell or chrome) for the stills. */
	browser: string;
	decoder: DecoderTool;
	/** Folder that keeps stills between runs. */
	stillsCache: string;
}

/**
 * The tools of the config; undefined when the host has none (config.ts
 * already refused a config with only some of them).
 */
export function modelToolsOf(
	config: Pick<
		UpdateConfig,
		"modelsDecoder" | "modelsPython" | "stillsBrowser" | "workDir"
	>
): ModelTools | undefined {
	const { modelsDecoder, modelsPython, stillsBrowser, workDir } = config;
	if (!(modelsDecoder && modelsPython && stillsBrowser)) {
		return;
	}
	return {
		browser: stillsBrowser,
		decoder: { dir: modelsDecoder, python: modelsPython },
		stillsCache: join(workDir, STILLS_CACHE_DIR),
	};
}

export interface ModelStepOptions {
	astcenc: string;
	log: (line: string) => void;
	steps: StepRecorder;
	tools: ModelTools;
}

/** The models and still functions; the tests pass stand-ins. */
export interface ModelStepDeps {
	extractModels: typeof extractModels;
	openRenderer: (browser: string) => Promise<StillRenderer>;
}

const REAL_DEPS: ModelStepDeps = {
	extractModels,
	openRenderer: openStillRenderer,
};

export interface ModelStepResult {
	models: ModelManifest;
	stills: StillRun;
}

/**
 * Steps "models" and "stills" on an extracted data folder, with the game
 * file's source opened by the caller (the extract step). A still step that
 * cannot start its browser fails the run; one model that does not draw is
 * listed in art/stills.json and keeps its 2D art.
 */
export async function runModelSteps(
	source: ApkSource,
	dataDir: string,
	{ astcenc, log, steps, tools }: ModelStepOptions,
	deps: ModelStepDeps = REAL_DEPS
): Promise<ModelStepResult> {
	const models = await steps.run("models", () =>
		deps.extractModels(
			source,
			new ExtractedData(dataDir),
			astcenc,
			tools.decoder,
			log
		)
	);
	log(`${Object.keys(models.models).length} models`);
	const stills = await steps.run("stills", () =>
		renderStills({
			cacheDir: tools.stillsCache,
			dataDir,
			log,
			openRenderer: () => deps.openRenderer(tools.browser),
		})
	);
	return { models, stills };
}
