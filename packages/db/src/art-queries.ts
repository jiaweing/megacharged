import {
	type StoredArt,
	type UiArtItem,
	uiArtItem,
} from "@mocodb/game-data/art";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { compareVersions } from "@mocodb/game-data/versions";

import { latestVersion, versionNumbers } from "./game-queries";
import { GameEntityModel, UiArtModel } from "./models/game.model";

/**
 * Art lookups for the image routes. A record's art is only ever found through
 * a released record: of the latest version, or, for the pictures of a record
 * that left the game or got a new name, of the last version that had it. A
 * record the latest version hides has no image URL that works.
 */

export type EntityArtRole = "cover" | "icon" | "map" | "still";

/**
 * Stored file name of one picture of a released record, or undefined. The
 * pages of old versions show records under the slug they had then, so a slug
 * the latest version does not have is looked up in the older live versions,
 * newest first. A record the latest version hides stays without a picture,
 * also under a slug from before it was renamed.
 */
export async function entityArtFile(
	role: EntityArtRole,
	kind: EntityKind,
	slug: string,
	size: string
): Promise<string | undefined> {
	const versions = await versionNumbers();
	const latest = versions.at(-1);
	if (!latest) {
		return;
	}
	const fileOf = (doc: { art?: unknown }): string | undefined =>
		(doc.art as StoredArt | undefined)?.[role]?.files[size];
	const files = { [`art.${role}.files`]: 1 };
	const current = await GameEntityModel.findOne(
		{ gameVersion: latest, kind, released: true, slug },
		files
	).lean();
	if (current) {
		return fileOf(current);
	}
	const older = await GameEntityModel.find(
		{ gameVersion: { $in: versions }, kind, released: true, slug },
		{ ...files, gameVersion: 1, key: 1 }
	).lean();
	const last = older
		.sort((a, b) => compareVersions(a.gameVersion, b.gameVersion))
		.at(-1);
	if (!last) {
		return;
	}
	const hidden = await GameEntityModel.exists({
		$or: [{ slug }, { key: last.key }],
		gameVersion: latest,
		kind,
		released: { $ne: true },
	});
	return hidden ? undefined : fileOf(last);
}

/** Stored file name of the 3D model of a released record, or undefined. */
export async function entityModelFile(
	kind: EntityKind,
	slug: string
): Promise<string | undefined> {
	const version = await latestVersion();
	if (!version) {
		return;
	}
	const doc = await GameEntityModel.findOne(
		{ gameVersion: version, kind, released: true, slug },
		{ "art.model.file": 1 }
	).lean();
	return (doc?.art as StoredArt | undefined)?.model?.file;
}

export async function listUiArt(): Promise<UiArtItem[]> {
	const version = await latestVersion();
	if (!version) {
		return [];
	}
	const docs = await UiArtModel.find({ gameVersion: version })
		.sort({ group: 1, name: 1 })
		.lean();
	return docs.map((doc) => uiArtItem(doc.name, doc.group, doc.label, doc.art));
}

export async function uiArtFile(
	name: string,
	size: string
): Promise<string | undefined> {
	const version = await latestVersion();
	if (!version) {
		return;
	}
	const doc = await UiArtModel.findOne({ gameVersion: version, name }).lean();
	return doc?.art.files[size];
}
