import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { STILL_SIZES, type StoredStill } from "@mocodb/game-data/art";

import { ART_DIR, isArtFileName, shownName } from "../art/art-files";
import { isModelFileName } from "../models/manifest";

/**
 * art/stills.json, written by the still step (render-stills.ts) and read by
 * the import. Kept apart so the import loads no drawing code.
 *
 * The file is not trusted: a data folder can be a hand-over, and the names
 * in it are joined to folders and stored on records. readStillManifest is
 * the one reader (import, still step and stills cache), and stillFor the one
 * way to look a still up.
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
 * still (encode-still.ts MIN_VISIBLE_SHARE). Rule 4: the game's bestiary
 * light, rim, tone curve and camera (game-light.ts). Rule 5: shine and rim
 * by each material's specularity, rim fading at the feet, sky by height.
 * Rule 6: reflections of the whole bounce light by specularity, metals too.
 * Rule 7: weapons and gadgets in the light of the game's item screen.
 * Rule 8: no rim on weapons and gadgets, and the item screen's colours read
 * as light values, so white gear is white, not pink or lavender.
 */
export const STILL_RULE = "8";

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

/** The main colour as encode-still.ts writes it. */
const STILL_COLOR = /^#[0-9a-f]{6}$/;
/** The blurred copy as encode-still.ts writes it: a WebP data URL in base64. */
const STILL_BLUR = /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/;
/** A real blur has a few hundred characters; the page puts it in a style. */
const MAX_BLUR_LENGTH = 4096;

type Parsed = Record<string, unknown>;

const isObject = (value: unknown): value is Parsed =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** Says why one manifest is refused: the file, then the key or field at fault. */
type Refusal = (problem: string, cause?: unknown) => Error;

function text(value: unknown, field: string, refusal: Refusal): string {
	if (typeof value !== "string") {
		throw refusal(`${field} is not text`);
	}
	return value;
}

function finite(value: unknown, field: string, refusal: Refusal): number {
	if (!(typeof value === "number" && Number.isFinite(value))) {
		throw refusal(`${field} is not a finite number`);
	}
	return value;
}

function object(value: unknown, field: string, refusal: Refusal): Parsed {
	if (!isObject(value)) {
		throw refusal(`${field} is not an object`);
	}
	return value;
}

/** The files of one still: sizes of STILL_SIZES only, art file names only. */
function stillFiles(
	value: unknown,
	still: string,
	refusal: Refusal
): Record<string, string> {
	const parsed = object(value, `${still}: files`, refusal);
	const sizes: readonly string[] = STILL_SIZES;
	for (const size of Object.keys(parsed)) {
		if (!sizes.includes(size)) {
			throw refusal(`${still}: unknown size ${shownName(size)}`);
		}
	}
	const files: Record<string, string> = {};
	for (const size of STILL_SIZES) {
		const file = Object.hasOwn(parsed, size) ? parsed[size] : undefined;
		if (file === undefined) {
			continue;
		}
		if (!isArtFileName(file)) {
			throw refusal(
				`${still}: bad file name ${shownName(file)} for size ${size}`
			);
		}
		files[size] = file;
	}
	return files;
}

/**
 * One still, built new from its checked fields. The parsed entry is never
 * passed on: the import stores the still on the record as it is, so a key
 * this does not name must not come through.
 */
function checkedStill(
	entry: unknown,
	model: string,
	refusal: Refusal
): StoredStill {
	const still = `the still of ${model}`;
	const parsed = object(entry, still, refusal);
	const blur = text(parsed.blur, `${still}: blur`, refusal);
	if (!(blur.length <= MAX_BLUR_LENGTH && STILL_BLUR.test(blur))) {
		throw refusal(`${still}: blur is not a WebP data URL`);
	}
	const color = text(parsed.color, `${still}: color`, refusal);
	if (!STILL_COLOR.test(color)) {
		throw refusal(`${still}: bad color ${shownName(color)}`);
	}
	return {
		blur,
		color,
		files: stillFiles(parsed.files, still, refusal),
		height: finite(parsed.height, `${still}: height`, refusal),
		width: finite(parsed.width, `${still}: width`, refusal),
	};
}

function checkedFailures(
	value: unknown,
	refusal: Refusal
): StillManifest["failures"] {
	if (!Array.isArray(value)) {
		throw refusal("failures is not a list");
	}
	return value.map((entry, index) => {
		const failure = object(entry, `failures[${index}]`, refusal);
		return {
			error: text(failure.error, `failures[${index}].error`, refusal),
			item: text(failure.item, `failures[${index}].item`, refusal),
		};
	});
}

function checkedTools(
	value: unknown,
	refusal: Refusal
): StillManifest["tools"] {
	return Object.fromEntries(
		Object.entries(object(value, "tools", refusal)).map(([tool, version]) => [
			tool,
			text(version, `tools: ${shownName(tool)}`, refusal),
		])
	);
}

/** The whole manifest, built new from checked fields. */
function checkedManifest(parsed: unknown, refusal: Refusal): StillManifest {
	const manifest = object(parsed, "the manifest", refusal);
	const stills: Record<string, StoredStill> = {};
	for (const [model, entry] of Object.entries(
		object(manifest.stills, "stills", refusal)
	)) {
		if (!isModelFileName(model)) {
			throw refusal(`bad model file name ${shownName(model)} in stills`);
		}
		stills[model] = checkedStill(entry, model, refusal);
	}
	return {
		createdAt: text(manifest.createdAt, "createdAt", refusal),
		failures: checkedFailures(manifest.failures, refusal),
		gameVersion: text(manifest.gameVersion, "gameVersion", refusal),
		rule: text(manifest.rule, "rule", refusal),
		stills,
		tools: checkedTools(manifest.tools, refusal),
	};
}

/**
 * The still manifest in a folder that holds `files/`, or undefined when the
 * folder has none. A manifest with a bad key, name, size, number or field
 * is refused as a whole with an error that names it; nothing is skipped
 * silently. A size that STILL_SIZES no longer has is refused as well, so a
 * change that removes a size has to empty the stills cache folder too: the
 * still step fails on a cache that still names the size.
 */
export function readStillManifest(dir: string): StillManifest | undefined {
	const path = join(dir, STILL_MANIFEST);
	if (!existsSync(path)) {
		return;
	}
	const refusal: Refusal = (problem, cause) =>
		new Error(`${path} refused: ${problem}`, { cause });
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(path, "utf8"));
	} catch (error) {
		throw refusal("not valid JSON", error);
	}
	return checkedManifest(parsed, refusal);
}

/** art/stills.json of an extracted data folder, or undefined. */
export const loadStillManifest = (dataDir: string): StillManifest | undefined =>
	readStillManifest(join(dataDir, ART_DIR));

/**
 * The still of a model file. Looks only at the manifest's own keys, and only
 * for a model file name, so a model called "__proto__" or "constructor" (the
 * model name comes from art/models.json) finds nothing.
 */
export function stillFor(
	manifest: StillManifest | undefined,
	model: unknown
): StoredStill | undefined {
	if (!(manifest && isModelFileName(model))) {
		return;
	}
	return Object.hasOwn(manifest.stills, model)
		? manifest.stills[model]
		: undefined;
}
