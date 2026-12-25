import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	renameSync,
	rmSync,
	statSync,
} from "node:fs";
import { join } from "node:path";

import { GameEntityModel, UiArtModel } from "@mocodb/db/models/game.model";

import {
	ART_DIR,
	ART_FILES_DIR,
	isArtFileName,
	shownName,
} from "../art/art-files";
import { isModelFileName } from "../models/manifest";
import { addArtFiles } from "./art-links";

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

/**
 * Whether a name is one the served art folder holds: a picture or still
 * (ART_FILE_NAME) or a model (MODEL_FILE_NAME), nothing else.
 */
const isServedFileName = (name: unknown): name is string =>
	isArtFileName(name) || isModelFileName(name);

/** Refused names an error lists; a crafted manifest can hold any number. */
const NAMES_SHOWN = 5;

/**
 * Throws unless every name of a set is a served file name. The names come
 * from art/manifest.json (sprite and map files), art/models.json (model
 * files) and art/stills.json (still files) of a data folder, which can be a
 * hand-over; none of the three is trusted here, whatever its reader checked.
 * The prune checks the names it would remove the same way ("removed").
 */
function assertArtFileNames(
	files: Iterable<unknown>,
	doing: "copied" | "removed" = "copied"
): void {
	const refused = [...files].filter((name) => !isServedFileName(name));
	if (refused.length === 0) {
		return;
	}
	const shown = refused.slice(0, NAMES_SHOWN).map(shownName).join(", ");
	const more =
		refused.length > NAMES_SHOWN
			? ` and ${refused.length - NAMES_SHOWN} more`
			: "";
	throw new Error(
		`art file name refused: ${shown}${more} (a file is ${doing} only under a content hash plus .webp or .glb)`
	);
}

/** Ending of a file that is still being copied; never served, never linked. */
const COPYING = ".copying";

/** Removes the half-written files a killed copy left in the served folder. */
function removeLeftoverCopies(target: string): void {
	for (const file of readdirSync(target)) {
		if (
			file.endsWith(COPYING) &&
			isServedFileName(file.slice(0, -COPYING.length))
		) {
			rmSync(join(target, file), { force: true });
		}
	}
}

/**
 * True when the served folder holds the whole file. The name is a content
 * hash, so another size than the source's means a copy that was cut.
 */
const isWholeCopy = (from: string, to: string): boolean =>
	existsSync(to) &&
	(!existsSync(from) || statSync(to).size === statSync(from).size);

/**
 * Copies the art files that released records and UI items use from the art
 * step's output into the folder the server serves (ART_DIR). Files of hidden
 * records are not copied, so they never reach the server.
 *
 * The whole set is checked before the first copy (assertArtFileNames), so a
 * refused set copies nothing and does not even create the target folder: a
 * name such as "../../x" would otherwise read outside art/files and write
 * outside the served folder.
 *
 * A file is written under a temporary name and then renamed, so the server
 * never sees half a file, and a cut file of an earlier run is replaced.
 */
export function copyArtFiles(
	dataDir: string,
	target: string,
	files: Set<string>
): { copied: number; present: number } {
	assertArtFileNames(files);
	const source = join(dataDir, ART_DIR, ART_FILES_DIR);
	mkdirSync(target, { recursive: true });
	removeLeftoverCopies(target);
	let copied = 0;
	let present = 0;
	for (const file of files) {
		const from = join(source, file);
		const to = join(target, file);
		if (isWholeCopy(from, to)) {
			present += 1;
			continue;
		}
		copyFileSync(from, `${to}${COPYING}`);
		renameSync(`${to}${COPYING}`, to);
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

/**
 * The kinds of served art files, by the name the art and models steps give
 * (MODEL_FILE_NAME and ART_FILE_NAME, through the same name checks the copy
 * uses).
 */
const PRUNE_KINDS = {
	models: isModelFileName,
	pictures: isArtFileName,
} as const satisfies Record<
	keyof ArtPrunePlan,
	(name: unknown) => name is string
>;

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
	const plan = (isKind: (name: unknown) => name is string): KindPrune => {
		const ours = files.filter((file) => isKind(file));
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

/**
 * Removes the files of a checked plan. Returns how many were removed. Every
 * name of the plan is checked before the first removal (assertArtFileNames),
 * so a plan that names anything but a served file name removes nothing.
 */
export function removeArtFiles(target: string, plan: ArtPrunePlan): number {
	const files = KIND_NAMES.flatMap((kind) => plan[kind].remove);
	assertArtFileNames(files, "removed");
	let removed = 0;
	for (const file of files) {
		rmSync(join(target, file));
		removed += 1;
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
