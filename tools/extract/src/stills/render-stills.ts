import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";

import type { StoredStill } from "@mocodb/game-data/art";
import { STILL_SIZES } from "@mocodb/game-data/art";

import { ART_DIR, ART_FILES_DIR, shownName } from "../art/art-files";
import { imageTools } from "../art/encode";
import {
	isModelFileName,
	MODEL_MANIFEST,
	type ModelManifest,
} from "../models/manifest";
import { encodeStill } from "./encode-still";
import {
	readStillManifest,
	STILL_MANIFEST,
	STILL_RULE,
	type StillManifest,
	stillFor,
} from "./manifest";
import type { StillRenderer } from "./still-page";

/**
 * The still step: one still per 3D model of art/models.json, drawn after the
 * models step. A model whose file (its content hash) already has a still of
 * the same STILL_RULE, in this data folder or in the cache folder of earlier
 * runs, keeps it and is not drawn again; only new or changed models are.
 */

export interface StillOptions {
	/**
	 * Folder that keeps stills between runs (its own stills.json and files/),
	 * so a new game version only draws the models that changed.
	 */
	cacheDir?: string;
	dataDir: string;
	log: (line: string) => void;
	/** Opens the drawing page; called once, and only when a still is missing. */
	openRenderer: () => Promise<StillRenderer>;
}

export interface StillRun {
	/** Models drawn in this run. */
	drawn: number;
	manifest: StillManifest;
	/** Models that kept a still of an earlier run. */
	reused: number;
}

const failure = (item: string, error: unknown) => ({
	error: error instanceof Error ? error.message : String(error),
	item,
});

/** A still of the current rule whose files are all in `filesDir`. */
const usable = (
	manifest: StillManifest | undefined,
	model: string,
	filesDir: string
): StoredStill | undefined => {
	const still =
		manifest?.rule === STILL_RULE ? stillFor(manifest, model) : undefined;
	const complete = STILL_SIZES.every((size) => {
		const file = still?.files[size];
		return file !== undefined && existsSync(join(filesDir, file));
	});
	return complete ? still : undefined;
};

/** Copies a still's files from one files folder to another. */
function copyStill(still: StoredStill, from: string, to: string): void {
	mkdirSync(to, { recursive: true });
	for (const size of STILL_SIZES) {
		const file = still.files[size];
		if (file && !existsSync(join(to, file))) {
			copyFileSync(join(from, file), join(to, file));
		}
	}
}

/** What the still step takes from art/models.json. */
interface ModelsToDraw {
	/** The model files, each once, sorted. */
	files: string[];
	gameVersion: string;
}

/**
 * Reads art/models.json for the still step. The file is not trusted here
 * (elsewhere it is only a cast), and both things the step takes from it go
 * into stills.json: the game version as it is, and each model file name as
 * a key, after it was joined to the files folder. So a game version that is
 * not text or a name that is not a model file name fails the step here,
 * before any other file is read, and the step never writes a stills.json
 * that readStillManifest refuses.
 */
function readModels(dataDir: string): ModelsToDraw {
	const name = `${ART_DIR}/${MODEL_MANIFEST}`;
	const path = join(dataDir, ART_DIR, MODEL_MANIFEST);
	if (!existsSync(path)) {
		throw new Error(`no ${name}: run the models step before the still step`);
	}
	const parsed = JSON.parse(
		readFileSync(path, "utf8")
	) as Partial<ModelManifest> | null;
	const gameVersion = parsed?.gameVersion;
	const models = parsed?.models;
	if (typeof gameVersion !== "string") {
		throw new Error(`${name} has no game version`);
	}
	if (typeof models !== "object" || models === null) {
		throw new Error(`${name} has no models`);
	}
	const named: unknown[] = Object.values(models).map((model) => model?.file);
	const files = named.filter(isModelFileName);
	if (files.length < named.length) {
		const bad = named.find((file) => !isModelFileName(file));
		throw new Error(
			`${name} names a model file that is not one: ${shownName(bad)}`
		);
	}
	return { files: [...new Set(files)].sort(), gameVersion };
}

/** Writes the cache's manifest: its earlier stills plus this run's. */
function updateCache(
	cacheDir: string,
	filesDir: string,
	manifest: StillManifest
): void {
	const cacheFiles = join(cacheDir, ART_FILES_DIR);
	const earlier = readStillManifest(cacheDir);
	const kept = earlier?.rule === STILL_RULE ? earlier.stills : {};
	for (const still of Object.values(manifest.stills)) {
		copyStill(still, filesDir, cacheFiles);
	}
	const cache: StillManifest = {
		...manifest,
		stills: { ...kept, ...manifest.stills },
	};
	writeFileSync(join(cacheDir, STILL_MANIFEST), JSON.stringify(cache, null, 1));
}

export async function renderStills(options: StillOptions): Promise<StillRun> {
	const { cacheDir, dataDir, log } = options;
	const { files, gameVersion } = readModels(dataDir);
	const artDir = join(dataDir, ART_DIR);
	const filesDir = join(artDir, ART_FILES_DIR);
	const cacheFiles = cacheDir ? join(cacheDir, ART_FILES_DIR) : undefined;
	const here = readStillManifest(artDir);
	const cached = cacheDir ? readStillManifest(cacheDir) : undefined;
	const manifest: StillManifest = {
		createdAt: new Date().toISOString(),
		failures: [],
		gameVersion,
		rule: STILL_RULE,
		stills: {},
		tools: { ...imageTools() },
	};
	let renderer: StillRenderer | undefined;
	let drawn = 0;
	let reused = 0;
	try {
		for (const file of files) {
			const kept = usable(here, file, filesDir);
			const fromCache =
				kept || !cacheFiles ? undefined : usable(cached, file, cacheFiles);
			if (kept || fromCache) {
				if (fromCache && cacheFiles) {
					copyStill(fromCache, cacheFiles, filesDir);
				}
				manifest.stills[file] = (kept ?? fromCache) as StoredStill;
				reused += 1;
				continue;
			}
			// A browser that does not start fails the step; one model that does not draw is listed.
			// biome-ignore lint/performance/noAwaitInLoops: one page draws one model at a time
			renderer ??= await options.openRenderer();
			try {
				const png = await renderer.render(
					new Uint8Array(readFileSync(join(filesDir, file)))
				);
				manifest.stills[file] = await encodeStill(filesDir, png);
				drawn += 1;
			} catch (error) {
				manifest.failures.push(failure(`still ${file}`, error));
			}
		}
		if (renderer) {
			manifest.tools.browser = renderer.tool;
		}
	} finally {
		await renderer?.close();
	}
	mkdirSync(artDir, { recursive: true });
	writeFileSync(
		join(artDir, STILL_MANIFEST),
		JSON.stringify(manifest, null, 1)
	);
	if (cacheDir) {
		updateCache(cacheDir, filesDir, manifest);
	}
	log(
		`${files.length} models: ${drawn} stills drawn, ${reused} kept, ${manifest.failures.length} failed`
	);
	return { drawn, manifest, reused };
}
