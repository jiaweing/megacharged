import {
	GameEntityModel,
	GameVersionModel,
	MapImageModel,
} from "@mocodb/db/models/game.model";
import type { EntityRef } from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";
import type { GameEntityRecord } from "@mocodb/game-data/records";
import { compareVersions } from "@mocodb/game-data/versions";
import type { AnyBulkWriteOperation } from "mongoose";

import type { ImportBuild } from "./build";
import { recomputeChanges } from "./changes";
import { refKey } from "./entity-factory";

const BATCH = 500;

export interface StoreSummary {
	/** Released records added, changed or removed against the version before. */
	changes: number;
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

export interface StoreOptions {
	/** Store release day; a re-import without it keeps the one stored before. */
	releasedAt?: Date;
}

/**
 * Replaces the records of one game version, recomputes first and last seen
 * versions for every key across all imported versions, and recomputes the
 * change records this version affects. Other versions stay.
 */
export async function storeVersion(
	build: ImportBuild,
	gameVersion: string,
	contentVersion: string,
	options: StoreOptions = {}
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
			...(options.releasedAt ? { releasedAt: options.releasedAt } : {}),
		},
		{ upsert: true }
	);
	await recomputeSeenVersions();
	const changes = await recomputeChanges(gameVersion);
	return {
		changes,
		counts,
		gameVersion,
		images: build.images.size,
		releasedCounts,
	};
}

async function recomputeSeenVersions(): Promise<void> {
	const rows = await GameEntityModel.find(
		{},
		{ gameVersion: 1, key: 1, kind: 1 }
	).lean();
	const seen = new Map<string, { ref: EntityRef; versions: string[] }>();
	for (const row of rows) {
		const ref: EntityRef = { key: row.key, kind: row.kind };
		const id = refKey(ref);
		const entry = seen.get(id) ?? { ref, versions: [] };
		entry.versions.push(row.gameVersion);
		seen.set(id, entry);
	}
	const updates: AnyBulkWriteOperation<GameEntityRecord>[] = [
		...seen.values(),
	].map(({ ref, versions }) => {
		const sorted = versions.sort(compareVersions);
		return {
			updateMany: {
				filter: { key: ref.key, kind: ref.kind },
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
