import { LIVE_VERSION } from "@mocodb/db/game-queries";
import {
	GameEntityModel,
	GameVersionModel,
	MapImageModel,
	UiArtModel,
} from "@mocodb/db/models/game.model";
import { type EntityKind, lineageId } from "@mocodb/game-data/kinds";
import type { GameEntityRecord, KindCounts } from "@mocodb/game-data/records";
import { compareVersions } from "@mocodb/game-data/versions";
import type { AnyBulkWriteOperation, Model } from "mongoose";

import type { UiArtDraft } from "./art-links";
import type { ImportBuild } from "./build";
import { recomputeChanges } from "./changes";
import { withStoreLock } from "./store-lock";

const BATCH = 500;

export interface StoreSummary {
	/** Released records added, changed or removed against the version before. */
	changes: number;
	counts: KindCounts;
	gameVersion: string;
	images: number;
	releasedCounts: KindCounts;
}

/** Test hooks: a hook that throws stops the import there, like a crash. */
export interface StoreHooks {
	afterBatch?: (written: number) => void | Promise<void>;
}

export interface StoreOptions {
	hooks?: StoreHooks;
	/** Hash of the built records and the art manifest, kept on the version. */
	importHash?: string;
	/** Store release day; a re-import without it keeps the one stored before. */
	releasedAt?: Date;
	/** Replaces the UI art of the version when given; left as it is otherwise. */
	ui?: UiArtDraft[];
	unreadableFiles?: number;
}

export const countBy = (kinds: EntityKind[]): KindCounts => {
	const counts: KindCounts = {};
	for (const kind of kinds) {
		counts[kind] = (counts[kind] ?? 0) + 1;
	}
	return counts;
};

/** Records per kind and released records per kind of a build. */
export const buildCounts = (
	build: ImportBuild
): { counts: KindCounts; releasedCounts: KindCounts } => ({
	counts: countBy(build.entities.map((entity) => entity.kind)),
	releasedCounts: countBy(
		build.entities
			.filter((entity) => entity.released)
			.map((entity) => entity.kind)
	),
});

const liveVersionNames = async (): Promise<string[]> =>
	(await GameVersionModel.find(LIVE_VERSION, { gameVersion: 1 }).lean()).map(
		(version) => version.gameVersion
	);

type VersionedModel = Model<{ gameVersion: string }>;

/**
 * Removes what a run that died left behind: records of versions that never
 * became live, and records without any version. The version being imported
 * is kept; its records are replaced key by key below.
 */
async function dropAbandoned(current: string): Promise<void> {
	const versions = await GameVersionModel.find(
		{},
		{ gameVersion: 1, live: 1 }
	).lean();
	const keep = new Set(
		versions
			.filter((v) => v.live !== false || v.gameVersion === current)
			.map((v) => v.gameVersion)
	);
	const models = [GameEntityModel, MapImageModel, UiArtModel].map(
		(model) => model as unknown as VersionedModel
	);
	for (const model of models) {
		// biome-ignore lint/performance/noAwaitInLoops: three small cleanups, one after the other
		const drop = (await model.distinct("gameVersion")).filter(
			(name) => !keep.has(name)
		);
		if (drop.length > 0) {
			await model.deleteMany({ gameVersion: { $in: drop } });
		}
	}
	await GameVersionModel.deleteMany({
		gameVersion: { $ne: current },
		live: false,
	});
}

/** Live versions (other than `except`) each record appears in, by lineage id. */
async function seenIn(except: string): Promise<Map<string, string[]>> {
	const versions = (await liveVersionNames()).filter((v) => v !== except);
	const rows = await GameEntityModel.find(
		{ gameVersion: { $in: versions } },
		{ gameVersion: 1, key: 1, kind: 1 }
	).lean();
	const seen = new Map<string, string[]>();
	for (const row of rows) {
		const id = lineageId(row);
		seen.set(id, [...(seen.get(id) ?? []), row.gameVersion]);
	}
	return seen;
}

/**
 * Writes `docs` for one version by key (insert or replace) and removes the
 * version's documents whose key is not in `docs`. Readers never see the
 * version without its records: old ones stay until their new one is written.
 */
async function upsertAndPrune<T>(
	model: Model<T>,
	gameVersion: string,
	docs: T[],
	keyOf: (doc: T) => Record<string, unknown>,
	afterBatch?: (written: number) => void | Promise<void>
): Promise<void> {
	const id = (doc: T) => JSON.stringify(keyOf(doc));
	for (let i = 0; i < docs.length; i += BATCH) {
		const operations = docs.slice(i, i + BATCH).map((doc) => ({
			replaceOne: {
				filter: { gameVersion, ...keyOf(doc) },
				replacement: doc,
				upsert: true,
			},
		}));
		// biome-ignore lint/performance/noAwaitInLoops: one batch at a time bounds memory and MongoDB load (the live api container has a small memory cap)
		await model.bulkWrite(operations as never, { ordered: true });
		await afterBatch?.(Math.min(i + BATCH, docs.length));
	}
	const wanted = new Set(docs.map(id));
	const existing = (await model
		.find({ gameVersion } as never, {
			_id: 1,
			key: 1,
			kind: 1,
			name: 1,
			scene: 1,
		})
		.lean()) as unknown as (T & { _id: unknown })[];
	const stale = existing
		.filter((doc) => !wanted.has(id(doc)))
		.map((doc) => doc._id);
	if (stale.length > 0) {
		await model.deleteMany({ _id: { $in: stale } } as never);
	}
}

/**
 * Stores the records of one game version without an empty window. A new
 * version is written while its version record says `live: false`, so readers
 * keep the previous version; a re-import replaces records by key and prunes
 * the rest. The last write marks the version live with its counts. Other
 * versions stay. One store runs at a time (see store-lock.ts); a second
 * waits for the first.
 */
export function storeVersion(
	build: ImportBuild,
	gameVersion: string,
	contentVersion: string,
	options: StoreOptions = {}
): Promise<StoreSummary> {
	return withStoreLock(() =>
		storeLocked(build, gameVersion, contentVersion, options)
	);
}

async function storeLocked(
	build: ImportBuild,
	gameVersion: string,
	contentVersion: string,
	options: StoreOptions
): Promise<StoreSummary> {
	await dropAbandoned(gameVersion);
	/* Repairs a run that died between its live mark and its recompute below. */
	await recomputeSeenVersions();
	await GameVersionModel.updateOne(
		{ gameVersion },
		{
			$setOnInsert: {
				contentVersion,
				counts: {},
				gameVersion,
				importedAt: new Date(),
				live: false,
				releasedCounts: {},
			},
		},
		{ upsert: true }
	);
	const seen = await seenIn(gameVersion);
	const records: GameEntityRecord[] = build.entities.map((entity) => {
		const versions = [...(seen.get(lineageId(entity)) ?? []), gameVersion].sort(
			compareVersions
		);
		return {
			...entity,
			firstSeenVersion: versions[0] ?? gameVersion,
			gameVersion,
			lastSeenVersion: versions.at(-1) ?? gameVersion,
		};
	});
	await upsertAndPrune(
		GameEntityModel,
		gameVersion,
		records,
		(doc) => ({ key: doc.key, kind: doc.kind }),
		options.hooks?.afterBatch
	);
	await upsertAndPrune(
		MapImageModel,
		gameVersion,
		[...build.images].map(([scene, png]) => ({
			gameVersion,
			png: Buffer.from(png),
			scene,
		})),
		(doc) => ({ scene: doc.scene })
	);
	if (options.ui) {
		await upsertAndPrune(
			UiArtModel,
			gameVersion,
			options.ui.map((item) => ({ ...item, gameVersion })),
			(doc) => ({ name: doc.name })
		);
	}
	const { counts, releasedCounts } = buildCounts(build);
	await GameVersionModel.updateOne(
		{ gameVersion },
		{
			$set: {
				contentVersion,
				counts,
				importedAt: new Date(),
				importHash: options.importHash,
				live: true,
				releasedCounts,
				unreadableFiles: options.unreadableFiles,
				...(options.releasedAt ? { releasedAt: options.releasedAt } : {}),
			},
		}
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

/**
 * Recomputes first and last seen versions across the live versions and
 * writes only the records whose values changed, so a run on unchanged data
 * writes nothing. Returns how many records changed.
 */
export async function recomputeSeenVersions(): Promise<number> {
	const rows = await GameEntityModel.find(
		{ gameVersion: { $in: await liveVersionNames() } },
		{
			firstSeenVersion: 1,
			gameVersion: 1,
			key: 1,
			kind: 1,
			lastSeenVersion: 1,
		}
	).lean();
	const versions = new Map<string, string[]>();
	for (const row of rows) {
		const id = lineageId(row);
		versions.set(id, [...(versions.get(id) ?? []), row.gameVersion]);
	}
	const updates: AnyBulkWriteOperation<GameEntityRecord>[] = [];
	for (const row of rows) {
		const sorted = (versions.get(lineageId(row)) ?? []).sort(compareVersions);
		const [first] = sorted;
		const last = sorted.at(-1);
		if (row.firstSeenVersion !== first || row.lastSeenVersion !== last) {
			updates.push({
				updateOne: {
					filter: { _id: row._id },
					update: {
						$set: { firstSeenVersion: first, lastSeenVersion: last },
					},
				},
			});
		}
	}
	for (let i = 0; i < updates.length; i += BATCH) {
		// biome-ignore lint/performance/noAwaitInLoops: one batch at a time bounds memory and MongoDB load
		await GameEntityModel.bulkWrite(updates.slice(i, i + BATCH), {
			ordered: false,
		});
	}
	return updates.length;
}
