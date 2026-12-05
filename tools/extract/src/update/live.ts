import { latestVersion } from "@mocodb/db/game-queries";
import {
	GameEntityModel,
	GameVersionModel,
	UiArtModel,
} from "@mocodb/db/models/game.model";
import { type EntityKind, lineageId } from "@mocodb/game-data/kinds";
import type { GameVersionRecord } from "@mocodb/game-data/records";

/**
 * What the update compares a new build with: the newest live version, its
 * records (only the fields the brakes, the diff and hold mode need) and its
 * picture count.
 */

export interface LiveRecord {
	contentHash: string;
	kind: EntityKind;
	name: string;
	released: boolean;
	slug: string;
}

export interface LiveSnapshot {
	/** Released records with art plus UI pictures. */
	pictures: number;
	/** By lineage id ("kind:key", "scene:key" for areas, rifts and dojos). */
	records: Map<string, LiveRecord>;
	version: GameVersionRecord;
}

/** The version record of one game version, live or not. */
export const versionRecord = async (
	gameVersion: string
): Promise<GameVersionRecord | undefined> =>
	(await GameVersionModel.findOne({ gameVersion }).lean()) ?? undefined;

export async function loadLiveSnapshot(): Promise<LiveSnapshot | undefined> {
	const gameVersion = await latestVersion();
	const version = gameVersion ? await versionRecord(gameVersion) : undefined;
	if (!(gameVersion && version)) {
		return;
	}
	const [docs, uiPictures] = await Promise.all([
		GameEntityModel.find(
			{ gameVersion },
			{
				art: 1,
				contentHash: 1,
				key: 1,
				kind: 1,
				name: 1,
				released: 1,
				slug: 1,
			}
		).lean(),
		UiArtModel.countDocuments({ gameVersion }),
	]);
	const records = new Map<string, LiveRecord>();
	let pictures = uiPictures;
	for (const doc of docs) {
		records.set(lineageId(doc), {
			contentHash: doc.contentHash,
			kind: doc.kind,
			name: doc.name,
			released: doc.released,
			slug: doc.slug,
		});
		if (doc.released && doc.art) {
			pictures += 1;
		}
	}
	return { pictures, records, version };
}
