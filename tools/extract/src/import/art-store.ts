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

/**
 * Removes art files from the served folder that nothing released uses any
 * more, for example the art of a record that a later import hides. Only files
 * named like the art step's output are touched. Returns how many were removed.
 */
export function pruneArtFiles(target: string, keep: Set<string>): number {
	let removed = 0;
	for (const file of readdirSync(target)) {
		const ours = ART_FILE_NAME.test(file) || MODEL_FILE_NAME.test(file);
		if (ours && !keep.has(file)) {
			rmSync(join(target, file));
			removed += 1;
		}
	}
	return removed;
}
