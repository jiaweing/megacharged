import type {
	ChangeCounts,
	DiffChange,
	EntityDetail,
	EntityHistory,
	HistoryEntry,
	VersionDiff,
	VersionInfo,
} from "@mocodb/game-data/api";
import type { ResolvedRef } from "@mocodb/game-data/entity";
import type { FieldChange } from "@mocodb/game-data/field-diff";
import {
	type EntityKind,
	isSceneKind,
	SCENE_KINDS,
} from "@mocodb/game-data/kinds";
import { collectRefs, refId } from "@mocodb/game-data/public-view";
import type { ChangeType, GameChangeRecord } from "@mocodb/game-data/records";
import { releaseDayOf } from "@mocodb/game-data/release-dates";
import {
	compareVersions,
	versionAfter,
	versionBefore,
} from "@mocodb/game-data/versions";

import {
	type DetailDoc,
	entityDetail,
	findReleased,
	LIVE_VERSION,
	type ReleasedIndex,
	releasedIndex,
	versionNumbers,
} from "./game-queries";
import {
	GameChangeModel,
	GameEntityModel,
	GameVersionModel,
} from "./models/game.model";

/**
 * The version history: versions with their change counts, the patch diff and
 * the history of one record, all read from game_changes (written by the
 * importer, released records only), and the page of a record that left the
 * game. Version order is by number everywhere.
 */

const RELEASED = { released: true } as const;

const emptyCounts = (): ChangeCounts => ({ added: 0, changed: 0, removed: 0 });

async function changeCounts(): Promise<Map<string, ChangeCounts>> {
	const rows = await GameChangeModel.aggregate<{
		_id: { gameVersion: string; type: ChangeType };
		count: number;
	}>([
		{
			$group: {
				_id: { gameVersion: "$gameVersion", type: "$type" },
				count: { $sum: 1 },
			},
		},
	]);
	const counts = new Map<string, ChangeCounts>();
	for (const { _id, count } of rows) {
		const entry = counts.get(_id.gameVersion) ?? emptyCounts();
		entry[_id.type] = count;
		counts.set(_id.gameVersion, entry);
	}
	return counts;
}

/** Release day of each imported version, when known. */
async function releaseDays(): Promise<Map<string, string | undefined>> {
	const rows = await GameVersionModel.find(LIVE_VERSION, {
		gameVersion: 1,
		releasedAt: 1,
	}).lean();
	return new Map(
		rows.map((row) => [
			row.gameVersion,
			releaseDayOf(row.gameVersion, row.releasedAt),
		])
	);
}

/** Every live version, newest first, with its changes against the one before. */
export async function listVersions(): Promise<VersionInfo[]> {
	const [versions, counts] = await Promise.all([
		GameVersionModel.find(LIVE_VERSION).lean(),
		changeCounts(),
	]);
	const numbers = versions.map((version) => version.gameVersion);
	return versions
		.map((version) => {
			const previousVersion = versionBefore(numbers, version.gameVersion);
			const releasedAt = releaseDayOf(version.gameVersion, version.releasedAt);
			return {
				contentVersion: version.contentVersion,
				counts: (version.releasedCounts ?? {}) as VersionInfo["counts"],
				gameVersion: version.gameVersion,
				importedAt: new Date(version.importedAt).toISOString(),
				...(previousVersion
					? {
							changes: counts.get(version.gameVersion) ?? emptyCounts(),
							previousVersion,
						}
					: {}),
				...(releasedAt ? { releasedAt } : {}),
			};
		})
		.sort((a, b) => compareVersions(b.gameVersion, a.gameVersion));
}

/**
 * Names and slugs of the records referenced inside field changes. A record is
 * looked up in each index in turn, so a reference that existed only in the
 * version before still gets its name.
 */
function linkedRefs(
	fields: readonly FieldChange[],
	indexes: readonly ReleasedIndex[]
): Record<string, ResolvedRef> {
	const linked: Record<string, ResolvedRef> = {};
	for (const field of fields) {
		collectRefs([field.before, field.after], (ref) => {
			const id = refId(ref.kind, ref.key);
			const hit = indexes
				.map((index) => index.get(id))
				.find((entry) => entry !== undefined);
			if (hit && !linked[id]) {
				linked[id] = {
					...ref,
					name: hit.name,
					slug: hit.slug,
					...(hit.variant ? { variant: hit.variant } : {}),
				};
			}
		});
	}
	return linked;
}

/**
 * Finds the changes whose record the latest version hides. The image routes
 * have no picture for those (entityArtFile in art-queries.ts, the same rule),
 * so the diff must not name one.
 */
async function hiddenNow(
	changes: readonly GameChangeRecord[],
	latest: string
): Promise<(change: GameChangeRecord) => boolean> {
	const rows = await GameEntityModel.find(
		{
			$or: [
				{ key: { $in: changes.map((change) => change.key) } },
				{ slug: { $in: changes.map((change) => change.slug) } },
			],
			gameVersion: latest,
		},
		{ key: 1, kind: 1, released: 1, slug: 1 }
	).lean();
	const shown = rows.filter((row) => row.released);
	const hidden = rows.filter((row) => !row.released);
	const shownSlugs = new Set(shown.map((row) => refId(row.kind, row.slug)));
	const hiddenSlugs = new Set(hidden.map((row) => refId(row.kind, row.slug)));
	const hiddenKeys = new Set(hidden.map((row) => refId(row.kind, row.key)));
	return ({ key, kind, slug }) =>
		!shownSlugs.has(refId(kind, slug)) &&
		(hiddenSlugs.has(refId(kind, slug)) || hiddenKeys.has(refId(kind, key)));
}

/**
 * A change as the patch page lists it, with the record's picture: an added
 * or changed record's from its version, a removed one's from the version
 * before, where it was last released. A record that is hidden now has none.
 */
const toDiffChange = (
	change: GameChangeRecord,
	index: ReleasedIndex,
	isHidden: (change: GameChangeRecord) => boolean
): DiffChange => {
	const hit = isHidden(change)
		? undefined
		: index.get(refId(change.kind, change.key));
	return {
		key: change.key,
		kind: change.kind,
		name: change.name,
		slug: change.slug,
		...(hit?.iconUrl ? { iconUrl: hit.iconUrl } : {}),
		...(hit?.still ? { still: hit.still } : {}),
		...(change.variant ? { variant: change.variant } : {}),
		...(change.type === "changed"
			? { fields: change.fields, moreFields: change.moreFields }
			: {}),
	};
};

const byName = (a: DiffChange, b: DiffChange): number =>
	a.name.localeCompare(b.name) ||
	(a.variant ?? "").localeCompare(b.variant ?? "", undefined, {
		numeric: true,
	});

/** Added, changed and removed released records against the version before. */
export async function diffVersion(
	gameVersion: string
): Promise<VersionDiff | undefined> {
	const [numbers, days] = await Promise.all([versionNumbers(), releaseDays()]);
	if (!numbers.includes(gameVersion)) {
		return;
	}
	const previousVersion = versionBefore(numbers, gameVersion);
	const releasedAt = days.get(gameVersion);
	const base = {
		gameVersion,
		...(previousVersion ? { previousVersion } : {}),
		...(releasedAt ? { releasedAt } : {}),
	};
	if (!previousVersion) {
		return { ...base, added: [], changed: [], linked: {}, removed: [] };
	}
	const [changes, ...indexes] = await Promise.all([
		GameChangeModel.find({ gameVersion }).lean(),
		releasedIndex(gameVersion),
		releasedIndex(previousVersion),
	]);
	const [current, before] = indexes;
	const isHidden = await hiddenNow(changes, numbers.at(-1) ?? gameVersion);
	const pick = (type: ChangeType): DiffChange[] =>
		changes
			.filter((change) => change.type === type)
			.map((change) =>
				toDiffChange(change, type === "removed" ? before : current, isHidden)
			)
			.sort(byName);
	return {
		...base,
		added: pick("added"),
		changed: pick("changed"),
		linked: linkedRefs(
			changes.flatMap((change) => change.fields),
			indexes
		),
		removed: pick("removed"),
	};
}

/** Where a record's page reads it from: its key and its last released version. */
interface Located {
	key: string;
	/** Versions in which the record is released, oldest first. */
	releasedIn: string[];
}

/**
 * Finds a record by the slug of its page: in the latest version first, then
 * in the newest older version that has a released record with that slug.
 * Only live versions count, so a staged import is never found.
 */
async function locate(
	kind: EntityKind,
	slug: string,
	numbers: readonly string[]
): Promise<Located | undefined> {
	const live = { $in: [...numbers] };
	const bySlug = await GameEntityModel.find(
		{ gameVersion: live, kind, slug, ...RELEASED },
		{ gameVersion: 1, key: 1 }
	).lean();
	const newest = bySlug
		.sort((a, b) => compareVersions(a.gameVersion, b.gameVersion))
		.at(-1);
	if (!newest) {
		return;
	}
	const latest = numbers.at(-1);
	const key =
		bySlug.find((doc) => doc.gameVersion === latest)?.key ?? newest.key;
	const rows = await GameEntityModel.find(
		{ gameVersion: live, key, kind, ...RELEASED },
		{ gameVersion: 1 }
	).lean();
	const releasedIn = rows.map((row) => row.gameVersion).sort(compareVersions);
	return { key, releasedIn };
}

/**
 * Whether a scene left its kind for another scene kind (a rift that became a
 * dojo): its old address then finds nothing, as it did not leave the game.
 */
async function movedKind(
	kind: EntityKind,
	located: Located,
	latest: string
): Promise<boolean> {
	if (!isSceneKind(kind) || located.releasedIn.at(-1) === latest) {
		return false;
	}
	const moved = await GameEntityModel.exists({
		gameVersion: latest,
		key: located.key,
		kind: { $in: SCENE_KINDS.filter((other) => other !== kind) },
		...RELEASED,
	});
	return moved !== null;
}

/** The first version after `last` (the record's last released version), if any. */
const removedAfter = (
	numbers: readonly string[],
	last: string | undefined
): string | undefined =>
	last && last !== numbers.at(-1) ? versionAfter(numbers, last) : undefined;

/** The history of one released record, newest change first. */
export async function entityHistory(
	kind: EntityKind,
	slug: string
): Promise<EntityHistory | undefined> {
	const numbers = await versionNumbers();
	const located = await locate(kind, slug, numbers);
	const firstVersion = located?.releasedIn[0];
	const lastVersion = located?.releasedIn.at(-1);
	if (!(located && firstVersion && lastVersion)) {
		return;
	}
	const [changes, days, last, lastIndex] = await Promise.all([
		GameChangeModel.find({ key: located.key, kind }).lean(),
		releaseDays(),
		GameEntityModel.findOne(
			{ gameVersion: lastVersion, key: located.key, kind, ...RELEASED },
			{ name: 1 }
		).lean(),
		releasedIndex(lastVersion),
	]);
	const entries: HistoryEntry[] = changes
		.sort((a, b) => compareVersions(b.gameVersion, a.gameVersion))
		.map((change) => {
			const releasedAt = days.get(change.gameVersion);
			return {
				fields: change.fields,
				gameVersion: change.gameVersion,
				moreFields: change.moreFields,
				type: change.type,
				...(releasedAt ? { releasedAt } : {}),
			};
		});
	const changedIn = [
		...new Set(
			changes
				.filter((change) => change.fields.length > 0)
				.flatMap((change) => [change.gameVersion, change.previousVersion])
		),
	];
	const indexes = [
		lastIndex,
		...(await Promise.all(
			changedIn
				.filter((version) => version !== lastVersion)
				.sort((a, b) => compareVersions(b, a))
				.map(releasedIndex)
		)),
	];
	const removedInVersion = removedAfter(numbers, lastVersion);
	return {
		entries,
		firstVersion,
		key: located.key,
		kind,
		linked: linkedRefs(
			changes.flatMap((change) => change.fields),
			indexes
		),
		name: last?.name ?? located.key,
		sinceOrEarlier: firstVersion === numbers[0],
		...(removedInVersion ? { removedInVersion } : {}),
	};
}

/**
 * The released records of an older version as a page of today links to them:
 * records still in the latest version use their latest slug, icon and still
 * (the only art the server has); the others keep their old slug and show no
 * art.
 */
async function indexForOldPage(
	gameVersion: string,
	latest: string
): Promise<ReleasedIndex> {
	const [old, current] = await Promise.all([
		releasedIndex(gameVersion),
		releasedIndex(latest),
	]);
	const merged: ReleasedIndex = new Map();
	for (const [id, entry] of old) {
		const now = current.get(id);
		merged.set(id, now ?? { ...entry, iconUrl: undefined, still: undefined });
	}
	return merged;
}

/**
 * One record of the latest version by slug; when it is not released there,
 * the newest older version in which it was, with `removedInVersion` set. A
 * record that is still in the game under another slug answers with its
 * current page (the caller can send the reader there).
 */
export async function getEntityOrRemoved(
	kind: EntityKind,
	slug: string
): Promise<EntityDetail | undefined> {
	const numbers = await versionNumbers();
	const latest = numbers.at(-1);
	if (!latest) {
		return;
	}
	const current = await findReleased(kind, slug, latest);
	if (current) {
		return entityDetail(current, await releasedIndex(latest));
	}
	const located = await locate(kind, slug, numbers);
	const lastVersion = located?.releasedIn.at(-1);
	if (!(located && lastVersion) || (await movedKind(kind, located, latest))) {
		return;
	}
	const doc = await GameEntityModel.findOne({
		gameVersion: lastVersion,
		key: located.key,
		kind,
		...RELEASED,
	}).lean<DetailDoc>();
	if (!doc) {
		return;
	}
	if (lastVersion === latest) {
		return entityDetail(doc, await releasedIndex(latest));
	}
	const removedInVersion = removedAfter(numbers, lastVersion);
	const detail = entityDetail(
		{ ...doc, art: undefined },
		await indexForOldPage(lastVersion, latest)
	);
	// The art and the map image are served for the latest version only.
	return {
		...detail,
		art: undefined,
		coverUrl: undefined,
		iconUrl: undefined,
		mapArtUrl: undefined,
		mapImageUrl: undefined,
		...(removedInVersion ? { removedInVersion } : {}),
	};
}
