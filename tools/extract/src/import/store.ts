import { compareVersions } from "@mocodb/db/game-queries";
import {
	GameEntityModel,
	GameVersionModel,
	MapImageModel,
} from "@mocodb/db/models/game.model";
import type { EntityKind } from "@mocodb/game-data/kinds";

import type { ImportBuild } from "./build";
import { refKey } from "./entity-factory";

const BATCH = 500;

export interface StoreSummary {
	counts: Partial<Record<EntityKind, number>>;
	gameVersion: string;
	images: number;
	releasedCounts: Partial<Record<EntityKind, number>>;
}

const countBy = (kinds: EntityKind[]): Partial<Record<EntityKind, number>> => {
	const counts: Partial<Record<EntityKind, number>> = {};
	for (const kind of kinds) {
		counts[kind] = (counts[kind] ?? 0) + 1;
	}
	return counts;
};

/**
 * Replaces the records of one game version and recomputes first and last seen
 * versions for every key across all imported versions. Other versions stay.
 */
export async function storeVersion(
	build: ImportBuild,
	gameVersion: string,
	contentVersion: string
): Promise<StoreSummary> {
	await GameEntityModel.deleteMany({ gameVersion });
	await MapImageModel.deleteMany({ gameVersion });

	for (let i = 0; i < build.entities.length; i += BATCH) {
		const batch = build.entities.slice(i, i + BATCH).map((entity) => ({
			...entity,
			firstSeenVersion: gameVersion,
			gameVersion,
			lastSeenVersion: gameVersion,
		}));
		// biome-ignore lint/performance/noAwaitInLoops: one batch at a time bounds memory and MongoDB load (local mongod runs with a 0.5 GB cache)
		await GameEntityModel.insertMany(batch, { ordered: true });
	}
	await MapImageModel.insertMany(
		[...build.images].map(([scene, png]) => ({
			gameVersion,
			png: Buffer.from(png),
			scene,
		}))
	);

	const counts = countBy(build.entities.map((entity) => entity.kind));
	const releasedCounts = countBy(
		build.entities
			.filter((entity) => entity.released)
			.map((entity) => entity.kind)
	);
	await GameVersionModel.updateOne(
		{ gameVersion },
		{
			contentVersion,
			counts,
			gameVersion,
			importedAt: new Date(),
			releasedCounts,
		},
		{ upsert: true }
	);
	await recomputeSeenVersions();
	return { counts, gameVersion, images: build.images.size, releasedCounts };
}

async function recomputeSeenVersions(): Promise<void> {
	const rows = await GameEntityModel.find(
		{},
		{ gameVersion: 1, key: 1, kind: 1 }
	).lean();
	const versionsByKey = new Map<string, string[]>();
	for (const row of rows) {
		const id = refKey({ key: row.key, kind: row.kind as EntityKind });
		versionsByKey.set(id, [...(versionsByKey.get(id) ?? []), row.gameVersion]);
	}
	const updates = [...versionsByKey.entries()].map(([id, versions]) => {
		const sorted = versions.sort(compareVersions);
		const [kind, ...rest] = id.split(":");
		return {
			updateMany: {
				filter: { key: rest.join(":"), kind },
				update: {
					$set: { firstSeenVersion: sorted[0], lastSeenVersion: sorted.at(-1) },
				},
			},
		};
	});
	for (let i = 0; i < updates.length; i += BATCH) {
		// biome-ignore lint/performance/noAwaitInLoops: one batch at a time bounds memory and MongoDB load
		await GameEntityModel.bulkWrite(updates.slice(i, i + BATCH), {
			ordered: false,
		});
	}
}
