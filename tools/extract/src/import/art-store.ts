import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	rmSync,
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
 */
function assertArtFileNames(files: Iterable<unknown>): void {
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
		`art file name refused: ${shown}${more} (a file is copied only under a content hash plus .webp or .glb)`
	);
}

/**
 * Copies the art files that released records and UI items use from the art
 * step's output into the folder the server serves (ART_DIR). Files of hidden
 * records are not copied, so they never reach the server.
 *
 * The whole set is checked before the first copy (assertArtFileNames), so a
 * refused set copies nothing and does not even create the target folder: a
 * name such as "../../x" would otherwise read outside art/files and write
 * outside the served folder.
 */
export function copyArtFiles(
	dataDir: string,
	target: string,
	files: Set<string>
): { copied: number; present: number } {
	assertArtFileNames(files);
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

/**
 * Removes art files from the served folder that nothing released uses any
 * more, for example the art of a record that a later import hides. Only files
 * named like the art step's output are touched. Returns how many were removed.
 */
export function pruneArtFiles(target: string, keep: Set<string>): number {
	let removed = 0;
	for (const file of readdirSync(target)) {
		if (isServedFileName(file) && !keep.has(file)) {
			rmSync(join(target, file));
			removed += 1;
		}
	}
	return removed;
}
