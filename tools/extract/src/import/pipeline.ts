import { resolve } from "node:path";

import type { ArtManifest } from "../art/extract-art";
import { loadStillManifest } from "../stills/manifest";
import {
	linkEntityArt,
	loadArtManifest,
	loadModelManifest,
	neededFiles,
	type UiArtDraft,
	uiArt,
} from "./art-links";
import { copyArtFiles, otherVersionFiles, pruneArtFiles } from "./art-store";
import { type BuildOptions, buildImport, type ImportBuild } from "./build";
import type { ExtractedData } from "./load";
import {
	linkStills,
	otherVersionStillFiles,
	releasedStillFiles,
} from "./still-links";
import { type StoreHooks, type StoreSummary, storeVersion } from "./store";

/**
 * The import of one extracted version, shared by import.ts and the update
 * job: build the records, link the art, then publish (art files first, the
 * records staged, the version marked live last, unused art removed).
 */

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
	/** Folder the server serves art from; required when the data has art. */
	artDir?: string;
	hooks?: StoreHooks;
	importHash?: string;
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
	options: BuildOptions = {}
): PreparedImport {
	const { gameVersion, contentVersion } = data.manifest;
	const build = buildImport(data, options);
	const art = loadArtManifest(data.dir);
	if (art && art.gameVersion !== gameVersion) {
		throw new Error(
			`art/manifest.json is for ${art.gameVersion}, not ${gameVersion}`
		);
	}
	const ui = art ? uiArt(data, art) : [];
	if (art) {
		/* The 3D models are an art step of their own; a data folder without it has none. */
		const models = loadModelManifest(data.dir);
		if (models && models.gameVersion !== gameVersion) {
			throw new Error(
				`art/models.json is for ${models.gameVersion}, not ${gameVersion}`
			);
		}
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
 * Writes a prepared import. Art files are copied before any record that
 * uses them is written, and files nothing uses any more are removed only
 * after the version is live.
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
	if (art && artDir) {
		/*
		 * Read back before anything is written: a still name on a record of
		 * another version that is not an art file name (addStillFiles) refuses
		 * the import here, not after the version is live. The files to keep
		 * are read again after the store, which first drops what a run that
		 * died left behind.
		 */
		await otherVersionStillFiles(gameVersion);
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
			ui: art ? ui : undefined,
			unreadableFiles: unreadableFiles(data),
		}
	);
	if (!(files && artDir)) {
		return { store };
	}
	const keep = new Set([
		...needed,
		...(await otherVersionFiles(gameVersion)),
		...(await otherVersionStillFiles(gameVersion)),
	]);
	return { art: { ...files, removed: pruneArtFiles(artDir, keep) }, store };
}
