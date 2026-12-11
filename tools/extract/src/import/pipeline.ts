import { resolve } from "node:path";

import type { ArtManifest } from "../art/extract-art";
import { loadStillManifest } from "../stills/manifest";
import {
	linkEntityArt,
	loadArtManifest,
	loadModelManifest,
	neededFiles,
	requireModelManifest,
	type UiArtDraft,
	uiArt,
} from "./art-links";
import {
	type ArtPrunePlan,
	assertPruneSafe,
	copyArtFiles,
	otherVersionFiles,
	planArtPrune,
	removeArtFiles,
} from "./art-store";
import { type BuildOptions, buildImport, type ImportBuild } from "./build";
import { jobItemKeys } from "./daily-jobs";
import type { ExtractedData } from "./load";
import {
	linkStills,
	otherVersionStillFiles,
	releasedStillFiles,
} from "./still-links";
import { type StoreHooks, type StoreSummary, storeVersion } from "./store";

/**
 * The import of one extracted version, shared by import.ts and the update
 * job: build the records, link the art, then publish (the art prune planned
 * and checked first, art files copied, the records staged, the version marked
 * live last, unused art removed).
 */

export interface PrepareOptions extends BuildOptions {
	/**
	 * Refuse art without art/models.json (import.ts, unless --without-models).
	 * The update job leaves it off: without its model tools it imports with
	 * no models, as it always has.
	 */
	requireModels?: boolean;
}

export interface PreparedImport {
	art?: ArtManifest;
	build: ImportBuild;
	contentVersion: string;
	data: ExtractedData;
	gameVersion: string;
	/** Art files that released records and UI items use. */
	needed: Set<string>;
	ui: UiArtDraft[];
}

export interface PublishOptions {
	/** Lets the art prune remove more files than its limit (see art-store.ts). */
	allowLargePrune?: boolean;
	/** Folder the server serves art from; required when the data has art. */
	artDir?: string;
	hooks?: StoreHooks;
	importHash?: string;
	/** Called with the art prune plan before anything is written. */
	onPrunePlan?: (plan: ArtPrunePlan) => void;
	/** Store release day; a re-import without it keeps the one stored before. */
	releasedAt?: Date;
}

export interface PublishResult {
	art?: { copied: number; present: number; removed: number };
	store: StoreSummary;
}

/** Game files the extractor could not read. */
export const unreadableFiles = (data: ExtractedData): number =>
	data.manifest.failures.length;

/** Builds the records of one extracted version and links its art. */
export function prepareImport(
	data: ExtractedData,
	options: PrepareOptions = {}
): PreparedImport {
	const { gameVersion, contentVersion } = data.manifest;
	const build = buildImport(data, options);
	const art = loadArtManifest(data.dir);
	if (art && art.gameVersion !== gameVersion) {
		throw new Error(
			`art/manifest.json is for ${art.gameVersion}, not ${gameVersion}`
		);
	}
	const ui = art ? uiArt(data, art, jobItemKeys(build.entities)) : [];
	if (art) {
		/* The 3D models are an art step of their own; without it every model would be unlinked. */
		const models = requireModelManifest(
			loadModelManifest(data.dir),
			gameVersion,
			!options.requireModels
		);
		linkEntityArt(data, art, build.entities, models);
		/* The stills of those models are the step after it (render-stills.ts). */
		const stills = loadStillManifest(data.dir);
		if (stills && stills.gameVersion !== gameVersion) {
			throw new Error(
				`art/stills.json is for ${stills.gameVersion}, not ${gameVersion}`
			);
		}
		linkStills(build.entities, stills);
	}
	return {
		art,
		build,
		contentVersion,
		data,
		gameVersion,
		needed: art
			? new Set([
					...neededFiles(build.entities, ui),
					...releasedStillFiles(build.entities),
				])
			: new Set(),
		ui,
	};
}

/**
 * Writes a prepared import. The art prune is planned and checked before
 * anything is written, so a refused run leaves the database and the served
 * files as they were. Art files are copied before any record that uses them
 * is written, and files nothing uses any more are removed only after the
 * version is live.
 */
export async function publishImport(
	prepared: PreparedImport,
	options: PublishOptions
): Promise<PublishResult> {
	const { art, build, data, gameVersion, needed, ui } = prepared;
	if (art && !options.artDir) {
		throw new Error("the data has art but no art folder is set (ART_DIR)");
	}
	const artDir = options.artDir ? resolve(options.artDir) : undefined;
	let prune: ArtPrunePlan | undefined;
	if (art && artDir) {
		/*
		 * Read back before anything is written: a still name on a record of
		 * another version that is not an art file name (addStillFiles in
		 * otherVersionStillFiles) refuses the import here, not after the
		 * version is live, and so does a prune past its limit
		 * (assertPruneSafe). The prune after the store removes only the
		 * files of this checked plan.
		 */
		const keep = new Set([
			...needed,
			...(await otherVersionFiles(gameVersion)),
			...(await otherVersionStillFiles(gameVersion)),
		]);
		prune = planArtPrune(artDir, keep);
		options.onPrunePlan?.(prune);
		assertPruneSafe(prune, options.allowLargePrune ?? false);
	}
	const files =
		art && artDir ? copyArtFiles(data.dir, artDir, needed) : undefined;
	const store = await storeVersion(
		build,
		gameVersion,
		prepared.contentVersion,
		{
			hooks: options.hooks,
			importHash: options.importHash,
			releasedAt: options.releasedAt,
			ui: art ? ui : undefined,
			unreadableFiles: unreadableFiles(data),
		}
	);
	if (!(files && artDir && prune)) {
		return { store };
	}
	return { art: { ...files, removed: removeArtFiles(artDir, prune) }, store };
}
