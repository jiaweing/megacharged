import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

import { UiArtModel } from "@mocodb/db/models/game.model";

import { ART_DIR, ART_FILES_DIR } from "../art/extract-art";
import type { UiArtDraft } from "./art-links";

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
