import { renderStills, type StillRun } from "./render-stills";
import { openStillRenderer } from "./still-page";

/**
 * The still step as the update job and stills.ts run it: after the models
 * step, on the same data folder. `MOCODB_STILLS_BROWSER` names the headless
 * Chromium (like ASTCENC names astcenc), and the cache folder keeps stills
 * between game versions so only changed models are drawn.
 */

export const STILLS_BROWSER_ENV = "MOCODB_STILLS_BROWSER";
/** Folder in the update job's work dir that keeps stills between runs. */
export const STILLS_CACHE_DIR = "stills-cache";

export interface StillStepOptions {
	/** Absolute path of a headless Chromium (chrome-headless-shell or chrome). */
	browser: string;
	cacheDir?: string;
	log: (line: string) => void;
}

export const runStillStep = (
	dataDir: string,
	{ browser, cacheDir, log }: StillStepOptions
): Promise<StillRun> =>
	renderStills({
		cacheDir,
		dataDir,
		log,
		openRenderer: () => openStillRenderer(browser),
	});
