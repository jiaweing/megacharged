import { LIVE_VERSION } from "@mocodb/db/game-queries";
import {
	GameChangeModel,
	GameEntityModel,
	GameVersionModel,
} from "@mocodb/db/models/game.model";
import {
	type ChangeSource,
	computeChanges,
	type VersionRecords,
} from "@mocodb/game-data/changes";
import { versionAfter, versionBefore } from "@mocodb/game-data/versions";

const BATCH = 500;

/** What the change computation reads of each stored record. */
const CHANGE_FIELDS = {
	data: 1,
	description: 1,
	key: 1,
	kind: 1,
	name: 1,
	refs: 1,
	released: 1,
	slug: 1,
	stats: 1,
	variant: 1,
} as const;

async function loadVersion(gameVersion: string): Promise<VersionRecords> {
	const docs = await GameEntityModel.find(
		{ gameVersion },
		CHANGE_FIELDS
	).lean();
	const records: ChangeSource[] = docs.map((doc) => ({
		data: doc.data,
		description: doc.description ?? undefined,
		key: doc.key,
		kind: doc.kind,
		name: doc.name,
		refs: doc.refs.map(({ key, kind }) => ({ key, kind })),
		released: doc.released,
		slug: doc.slug,
		stats: doc.stats.map(({ label, source, value }) => ({
			label,
			source,
			value,
		})),
		variant: doc.variant ?? undefined,
	}));
	return { gameVersion, records };
}

/** Replaces the change records of one version against the version just below it. */
async function rewriteChanges(
	versions: readonly string[],
	gameVersion: string
): Promise<number> {
	await GameChangeModel.deleteMany({ gameVersion });
	const previous = versionBefore(versions, gameVersion);
	if (!previous) {
		return 0;
	}
	// Older builds were read without some kinds; those give no fake rows.
	const changes = computeChanges(
		await loadVersion(gameVersion),
		await loadVersion(previous),
		{ bothReadOnly: true }
	);
	for (let i = 0; i < changes.length; i += BATCH) {
		// biome-ignore lint/performance/noAwaitInLoops: one batch at a time bounds memory and MongoDB load
		await GameChangeModel.insertMany(changes.slice(i, i + BATCH), {
			ordered: true,
		});
	}
	return changes.length;
}

/**
 * After `gameVersion` is stored: recomputes its own change records and those
 * of the next higher version, whose version before may now be this one. Only
 * version numbers decide the order, so any import order gives the same result.
 * Returns the number of change records written for `gameVersion`.
 */
export async function recomputeChanges(gameVersion: string): Promise<number> {
	const versions: string[] = await GameVersionModel.distinct(
		"gameVersion",
		LIVE_VERSION
	);
	const written = await rewriteChanges(versions, gameVersion);
	const next = versionAfter(versions, gameVersion);
	if (next) {
		await rewriteChanges(versions, next);
	}
	return written;
}
