import { GameEntityModel } from "@mocodb/db/models/game.model";
import { STILL_SIZES, type StoredArt } from "@mocodb/game-data/art";

import { isArtFileName, shownName } from "../art/art-files";
import { type StillManifest, stillFor } from "../stills/manifest";
import type { DraftEntity } from "./entity-factory";

/**
 * Links the stills of the still step (art/stills.json) to the records whose
 * 3D model they show, as `art.still` next to `art.model`, and names their
 * files for the copy into ART_DIR and the prune that follows a publish.
 *
 * Still files are collected here, apart from the other record art: the
 * record art helpers in art-links.ts and art-store.ts (addArtFiles,
 * otherVersionFiles) are security-owned and collect icons, covers, map
 * pictures and models only. The import pipeline (pipeline.ts) adds the
 * files of releasedStillFiles to the files it copies into ART_DIR and
 * keeps, and the files of otherVersionStillFiles to the files the prune
 * keeps.
 *
 * The manifest comes through its one strict reader (readStillManifest), and
 * a still is looked up through stillFor, by the manifest's own keys only.
 */

/** Sets `art.still` on every record whose model has a still. */
export function linkStills(
	entities: DraftEntity[],
	stills: StillManifest | undefined
): number {
	let linked = 0;
	for (const entity of entities) {
		const still = stillFor(stills, entity.art?.model?.file);
		if (entity.art && still) {
			entity.art = { ...entity.art, still };
			linked += 1;
		}
	}
	return linked;
}

/**
 * Adds the files of a record's still to a set, for the sizes of STILL_SIZES
 * (a size the still does not have adds nothing). A name that is not an art
 * file name is refused with an error, whether the still comes from this
 * import or was read back from a record of another version: the set names
 * files to copy and to keep, so a bad name is neither passed on nor left
 * out without a word.
 */
export function addStillFiles(
	files: Set<string>,
	art: Pick<StoredArt, "still"> | undefined | null
): void {
	const sizes: Record<string, unknown> | undefined = art?.still?.files;
	if (!sizes) {
		return;
	}
	for (const size of STILL_SIZES) {
		const file = Object.hasOwn(sizes, size) ? sizes[size] : undefined;
		if (file === undefined || file === null) {
			continue;
		}
		if (!isArtFileName(file)) {
			throw new Error(
				`still file name refused: ${shownName(file)} (size ${size})`
			);
		}
		files.add(file);
	}
}

/** Still files of the released records of one import. */
export function releasedStillFiles(entities: DraftEntity[]): Set<string> {
	const files = new Set<string>();
	for (const entity of entities) {
		if (entity.released) {
			addStillFiles(files, entity.art);
		}
	}
	return files;
}

/**
 * Still files that released records of the other imported versions use; an
 * import of one version must leave these in place (as otherVersionFiles).
 */
export async function otherVersionStillFiles(
	gameVersion: string
): Promise<Set<string>> {
	const records = await GameEntityModel.find(
		{
			"art.still": { $exists: true },
			gameVersion: { $ne: gameVersion },
			released: true,
		},
		{ "art.still": 1 }
	).lean();
	const files = new Set<string>();
	for (const record of records) {
		addStillFiles(files, record.art as StoredArt | undefined);
	}
	return files;
}
