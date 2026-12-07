import {
	type StoredArt,
	type UiArtItem,
	uiArtItem,
} from "@mocodb/game-data/art";
import type { EntityKind } from "@mocodb/game-data/kinds";

import { latestVersion } from "./game-queries";
import { GameEntityModel, UiArtModel } from "./models/game.model";

/**
 * Art lookups for the image routes. A record's art is only ever found through
 * a released record of the latest version, so hidden records have no image
 * URL that works.
 */

export type EntityArtRole = "cover" | "icon" | "map" | "still";

/** Stored file name of one picture of a released record, or undefined. */
export async function entityArtFile(
	role: EntityArtRole,
	kind: EntityKind,
	slug: string,
	size: string
): Promise<string | undefined> {
	const version = await latestVersion();
	if (!version) {
		return;
	}
	const doc = await GameEntityModel.findOne(
		{ gameVersion: version, kind, released: true, slug },
		{ [`art.${role}.files`]: 1 }
	).lean();
	const art = doc?.art as StoredArt | undefined;
	return art?.[role]?.files[size];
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
