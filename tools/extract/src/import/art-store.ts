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

/** The files of one kind a prune would remove, out of all of that kind. */
export interface KindPrune {
	ours: number;
	remove: string[];
}

/**
 * The art files a prune would remove, per kind. Models are a small share of
 * all files, so each kind is counted and limited on its own.
 */
export interface ArtPrunePlan {
	models: KindPrune;
	pictures: KindPrune;
}

/** The kinds of served art files, by the name the art and models steps give. */
const PRUNE_KINDS = {
	models: MODEL_FILE_NAME,
	pictures: ART_FILE_NAME,
} as const satisfies Record<keyof ArtPrunePlan, RegExp>;

type PruneKind = keyof typeof PRUNE_KINDS;
const KIND_NAMES = Object.keys(PRUNE_KINDS) as PruneKind[];

/**
 * A prune may remove this many files of a kind, or this share of that kind,
 * without a flag.
 */
export const PRUNE_FREE_FILES = 5;
export const PRUNE_FREE_SHARE = 0.1;

/** Flag that lets an import remove more art files than the limit above. */
export const ALLOW_LARGE_PRUNE = "--allow-large-prune";

/**
 * The art files in the served folder that nothing released uses any more,
 * for example the art of a record that a later import hides. Only files named
 * like the art or models step's output count.
 */
export function planArtPrune(target: string, keep: Set<string>): ArtPrunePlan {
	const files = existsSync(target) ? readdirSync(target) : [];
	const plan = (pattern: RegExp): KindPrune => {
		const ours = files.filter((file) => pattern.test(file));
		return {
			ours: ours.length,
			remove: ours.filter((file) => !keep.has(file)),
		};
	};
	return {
		models: plan(PRUNE_KINDS.models),
		pictures: plan(PRUNE_KINDS.pictures),
	};
}

/** "pictures to remove: N of M, models to remove: N of M" */
export function describePrune(plan: ArtPrunePlan): string {
	const line = (kind: PruneKind) =>
		`${kind} to remove: ${plan[kind].remove.length} of ${plan[kind].ours}`;
	return `${line("pictures")}, ${line("models")}`;
}

/**
 * Refuses a prune that would remove more than a few files and more than a
 * tenth of one kind, unless the caller passed the flag. A missing, empty or
 * half-failed manifest unlinks art, and the prune would then delete the files
 * live pages still need.
 */
export function assertPruneSafe(plan: ArtPrunePlan, allowLarge: boolean) {
	if (allowLarge) {
		return;
	}
	for (const kind of KIND_NAMES) {
		const { ours, remove } = plan[kind];
		const limit = Math.max(PRUNE_FREE_FILES, ours * PRUNE_FREE_SHARE);
		if (remove.length > limit) {
			throw new Error(
				`the import would remove ${remove.length} of ${ours} ${kind} (limit ${Math.floor(limit)}): check art/manifest.json and art/models.json, or pass ${ALLOW_LARGE_PRUNE} if that is meant`
			);
		}
	}
}

/** Removes the files of a checked plan. Returns how many were removed. */
export function removeArtFiles(target: string, plan: ArtPrunePlan): number {
	let removed = 0;
	for (const kind of KIND_NAMES) {
		for (const file of plan[kind].remove) {
			rmSync(join(target, file));
			removed += 1;
		}
	}
	return removed;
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
