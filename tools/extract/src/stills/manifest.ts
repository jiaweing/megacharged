import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { StoredStill } from "@mocodb/game-data/art";

import { ART_DIR } from "../art/art-files";

/**
 * art/stills.json, written by the still step (render-stills.ts) and read by
 * the import. Kept apart so the import loads no drawing code.
 */

export const STILL_MANIFEST = "stills.json";
/** Names the headless Chromium of the still step, like ASTCENC names astcenc. */
export const STILLS_BROWSER_ENV = "MOCODB_STILLS_BROWSER";
/** Folder in the update job's work folder that keeps stills between runs. */
export const STILLS_CACHE_DIR = "stills-cache";

/**
 * Version of the still rule: camera, lights and pose (apps/web components/
 * game/model-stage.ts), sizes and encoding. Bump it when one of them changes
 * and every still is drawn again; otherwise a model whose file (content hash)
 * is unchanged keeps its still. Rule 3: a drawing with nothing visible is no
 * still (encode-still.ts MIN_VISIBLE_SHARE).
 */
export const STILL_RULE = "3";

export interface StillManifest {
	createdAt: string;
	failures: { error: string; item: string }[];
	gameVersion: string;
	/** STILL_RULE the stills were drawn with. */
	rule: string;
	/** By model file name (content hash plus ".glb", as in models.json). */
	stills: Record<string, StoredStill>;
	tools: Record<string, string>;
}

/** The still manifest in a folder that holds `files/`, or undefined. */
export function readStillManifest(dir: string): StillManifest | undefined {
	const path = join(dir, STILL_MANIFEST);
	return existsSync(path)
		? (JSON.parse(readFileSync(path, "utf8")) as StillManifest)
		: undefined;
}

/** art/stills.json of an extracted data folder, or undefined. */
export const loadStillManifest = (dataDir: string): StillManifest | undefined =>
	readStillManifest(join(dataDir, ART_DIR));
