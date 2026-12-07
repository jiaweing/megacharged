import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	rmSync,
} from "node:fs";
import { join } from "node:path";

import { GameEntityModel, UiArtModel } from "@mocodb/db/models/game.model";

import { ART_FILE_NAME } from "../art/encode";
import { ART_DIR, ART_FILES_DIR } from "../art/extract-art";
import { MODEL_FILE_NAME } from "../models/manifest";
import { addArtFiles, type UiArtDraft } from "./art-links";

/**
 * Art files that released records and UI items of the other imported game
 * versions use; an import of one version must leave these in place.
 */
export async function otherVersionFiles(
	gameVersion: string
): Promise<Set<string>> {
	const files = new Set<string>();
	const others = { gameVersion: { $ne: gameVersion } };
	const records = await GameEntityModel.find(
		{ ...others, art: { $exists: true }, released: true },
		{ art: 1 }
	).lean();
	for (const record of records) {
		addArtFiles(files, record.art);
	}
	for (const item of await UiArtModel.find(others, { art: 1 }).lean()) {
		addArtFiles(files, item.art);
	}
	return files;
}

/** Replaces the UI art records of one game version. */
export async function storeUiArt(
	gameVersion: string,
	items: UiArtDraft[]
): Promise<void> {
	await UiArtModel.deleteMany({ gameVersion });
	await UiArtModel.insertMany(items.map((item) => ({ ...item, gameVersion })));
}

/**
 * Copies the art files that released records and UI items use from the art
 * step's output into the folder the server serves (ART_DIR). Files of hidden
 * records are not copied, so they never reach the server.
 */
export function copyArtFiles(
	dataDir: string,
	target: string,
	files: Set<string>
): { copied: number; present: number } {
	const source = join(dataDir, ART_DIR, ART_FILES_DIR);
	mkdirSync(target, { recursive: true });
	let copied = 0;
	let present = 0;
	for (const file of files) {
		const to = join(target, file);
		if (existsSync(to)) {
			present += 1;
			continue;
		}
		copyFileSync(join(source, file), to);
		copied += 1;
	}
	return { copied, present };
}

/** The art files a prune would remove, out of all files named like ours. */
export interface ArtPrunePlan {
	ours: number;
	remove: string[];
}

/** A prune may remove this many files, or this share of ours, without a flag. */
export const PRUNE_FREE_FILES = 5;
export const PRUNE_FREE_SHARE = 0.1;

/** Flag that lets an import remove more art files than the limit above. */
export const ALLOW_LARGE_PRUNE = "--allow-large-prune";

/**
 * The art files in the served folder that nothing released uses any more,
 * for example the art of a record that a later import hides. Only files named
 * like the art step's output count.
 */
export function planArtPrune(target: string, keep: Set<string>): ArtPrunePlan {
	if (!existsSync(target)) {
		return { ours: 0, remove: [] };
	}
	const ours = readdirSync(target).filter(
		(file) => ART_FILE_NAME.test(file) || MODEL_FILE_NAME.test(file)
	);
	return { ours: ours.length, remove: ours.filter((file) => !keep.has(file)) };
}

/**
 * Refuses a prune that would remove more than a few files and more than a
 * tenth of them, unless the caller passed the flag. A missing, empty or
 * half-failed manifest unlinks art, and the prune would then delete the files
 * live pages still need.
 */
export function assertPruneSafe(plan: ArtPrunePlan, allowLarge: boolean) {
	const limit = Math.max(PRUNE_FREE_FILES, plan.ours * PRUNE_FREE_SHARE);
	if (plan.remove.length > limit && !allowLarge) {
		throw new Error(
			`the import would remove ${plan.remove.length} of ${plan.ours} art files (limit ${Math.floor(limit)}): check art/manifest.json and art/models.json, or pass ${ALLOW_LARGE_PRUNE} if that is meant`
		);
	}
}

/** Removes the files of a checked plan. Returns how many were removed. */
export function removeArtFiles(target: string, plan: ArtPrunePlan): number {
	for (const file of plan.remove) {
		rmSync(join(target, file));
	}
	return plan.remove.length;
}

/**
 * Plans, checks and removes in one step. Returns how many were removed.
 */
export function pruneArtFiles(
	target: string,
	keep: Set<string>,
	allowLarge = false
): number {
	const plan = planArtPrune(target, keep);
	assertPruneSafe(plan, allowLarge);
	return removeArtFiles(target, plan);
}
