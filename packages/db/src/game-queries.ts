import type {
	DiffChange,
	EntityDetail,
	EntitySummary,
	SearchResult,
	SitemapEntry,
	VersionDiff,
	VersionInfo,
} from "@mocodb/game-data/api";
import {
	type ArtFileSets,
	artShortcuts,
	entityArt,
} from "@mocodb/game-data/art";
import type { EntityRef, ResolvedRef } from "@mocodb/game-data/entity";
import { type EntityKind, KIND_INFO } from "@mocodb/game-data/kinds";
import {
	collectRefs,
	refId,
	stripUnreleased,
} from "@mocodb/game-data/public-view";
import { compareVersions } from "@mocodb/game-data/versions";

import {
	GameEntityModel,
	GameVersionModel,
	MapImageModel,
} from "./models/game.model";

/**
 * The query layer of the game data. Every function here only ever returns
 * records with `released: true`, and strips references to unreleased records
 * from embedded data, so nothing unreleased can leave the API.
 */

const SEARCH_LIMIT = 50;
const WHITESPACE = /\s+/;
const RELEASED = { released: true } as const;

export async function listVersions(): Promise<VersionInfo[]> {
	const versions = await GameVersionModel.find().lean();
	return versions
		.map((version) => ({
			contentVersion: version.contentVersion,
			counts: (version.releasedCounts ?? {}) as VersionInfo["counts"],
			gameVersion: version.gameVersion,
			importedAt: new Date(version.importedAt).toISOString(),
		}))
		.sort((a, b) => compareVersions(b.gameVersion, a.gameVersion));
}

export async function latestVersion(): Promise<string | undefined> {
	return (await listVersions())[0]?.gameVersion;
}

export type ReleasedIndex = Map<
	string,
	{ iconUrl?: string; name: string; slug: string; variant?: string }
>;

/** Projection of what a list item needs. */
const SUMMARY_FIELDS = {
	"art.cover.files": 1,
	"art.icon.files": 1,
	description: 1,
	key: 1,
	kind: 1,
	name: 1,
	slug: 1,
	stats: 1,
	variant: 1,
} as const;

const shortcutsOf = (doc: {
	art?: ArtFileSets | null;
	kind: string;
	slug: string;
}) => artShortcuts(doc.kind as EntityKind, doc.slug, doc.art ?? undefined);

export async function releasedIndex(
	gameVersion: string
): Promise<ReleasedIndex> {
	const docs = await GameEntityModel.find(
		{ gameVersion, ...RELEASED },
		{ "art.icon.files": 1, key: 1, kind: 1, name: 1, slug: 1, variant: 1 }
	).lean();
	return new Map(
		docs.map((doc) => [
			refId(doc.kind, doc.key),
			{
				iconUrl: shortcutsOf(doc).iconUrl,
				name: doc.name,
				slug: doc.slug,
				variant: doc.variant ?? undefined,
			},
		])
	);
}

type SummaryDoc = Parameters<typeof shortcutsOf>[0] &
	Pick<EntitySummary, "key" | "name"> & {
		description?: string | null;
		stats: unknown;
		variant?: string | null;
	};

const toSummary = (doc: SummaryDoc): EntitySummary => ({
	...shortcutsOf(doc),
	description: doc.description ?? undefined,
	key: doc.key,
	kind: doc.kind as EntityKind,
	name: doc.name,
	slug: doc.slug,
	stats: doc.stats as EntitySummary["stats"],
	variant: doc.variant ?? undefined,
});

/** By name, then by variant, with numbers in order ("Tier 2" before "Tier 10"). */
const byNameAndVariant = (
	a: { name: string; variant?: string },
	b: { name: string; variant?: string }
): number =>
	a.name.localeCompare(b.name) ||
	(a.variant ?? "").localeCompare(b.variant ?? "", undefined, {
		numeric: true,
	});

export const resolveVersion = async (
	gameVersion?: string
): Promise<string | undefined> => gameVersion ?? (await latestVersion());

export async function listEntities(
	kind: EntityKind,
	gameVersion?: string
): Promise<EntitySummary[]> {
	const version = await resolveVersion(gameVersion);
	if (!version) {
		return [];
	}
	const docs = await GameEntityModel.find(
		{ gameVersion: version, kind, ...RELEASED },
		SUMMARY_FIELDS
	).lean();
	return docs.map(toSummary).sort(byNameAndVariant);
}

export const mapImagePath = (kind: EntityKind, slug: string): string =>
	`/api/maps/${kind}/${slug}.png`;

export async function getEntity(
	kind: EntityKind,
	slug: string,
	gameVersion?: string
): Promise<EntityDetail | undefined> {
	const version = await resolveVersion(gameVersion);
	if (!version) {
		return;
	}
	const doc = await GameEntityModel.findOne({
		gameVersion: version,
		kind,
		slug,
		...RELEASED,
	}).lean();
	if (!doc) {
		return;
	}
	const index = await releasedIndex(version);
	const refs: ResolvedRef[] = [];
	for (const raw of doc.refs as EntityRef[]) {
		const hit = index.get(refId(raw.kind, raw.key));
		if (hit) {
			refs.push({ ...raw, ...hit });
		}
	}
	const data = stripUnreleased(doc.data, index) as EntityDetail["data"];
	const linked: Record<string, ResolvedRef> = {};
	collectRefs(data, (ref) => {
		const id = refId(ref.kind, ref.key);
		const hit = index.get(id);
		if (hit) {
			linked[id] = { ...ref, ...hit };
		}
	});
	const hasMap =
		typeof data === "object" &&
		data !== null &&
		"map" in data &&
		data.map !== undefined;
	const art = entityArt(doc.kind as EntityKind, doc.slug, doc.art ?? undefined);
	return {
		...shortcutsOf(doc),
		art,
		data,
		description: doc.description ?? undefined,
		descriptionKey: doc.descriptionKey ?? undefined,
		firstSeenVersion: doc.firstSeenVersion,
		gameVersion: doc.gameVersion,
		key: doc.key,
		kind: doc.kind as EntityKind,
		lastSeenVersion: doc.lastSeenVersion,
		linked,
		mapArtUrl: art?.map?.url,
		mapImageUrl: hasMap
			? mapImagePath(doc.kind as EntityKind, doc.slug)
			: undefined,
		name: doc.name,
		nameKey: doc.nameKey ?? undefined,
		refs,
		releaseRule: doc.releaseRule,
		slug: doc.slug,
		stats: doc.stats as EntityDetail["stats"],
		variant: doc.variant ?? undefined,
	};
}

const escapeRegex = (text: string): string =>
	text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function searchEntities(
	query: string,
	gameVersion?: string
): Promise<SearchResult[]> {
	const version = await resolveVersion(gameVersion);
	const words = query.toLowerCase().split(WHITESPACE).filter(Boolean);
	if (!version || words.length === 0) {
		return [];
	}
	const docs = await GameEntityModel.find(
		{
			gameVersion: version,
			...RELEASED,
			$and: words.map((word) => ({
				searchText: { $regex: escapeRegex(word) },
			})),
		},
		SUMMARY_FIELDS
	)
		.limit(SEARCH_LIMIT * 4)
		.lean();
	const lowered = query.toLowerCase();
	const score = (name: string): number => {
		const n = name.toLowerCase();
		if (n === lowered) {
			return 0;
		}
		return n.startsWith(lowered) ? 1 : 2;
	};
	return docs
		.map((doc) => toSummary({ ...doc, stats: [] }))
		.sort((a, b) => score(a.name) - score(b.name) || byNameAndVariant(a, b))
		.slice(0, SEARCH_LIMIT)
		.map((summary) => ({
			...summary,
			kindLabel: KIND_INFO[summary.kind].label,
		}));
}

interface HashRow {
	contentHash: string;
	key: string;
	kind: string;
	name: string;
	slug: string;
	variant?: string | null;
}

const releasedHashes = async (
	gameVersion: string
): Promise<Map<string, HashRow>> => {
	const docs = await GameEntityModel.find(
		{ gameVersion, ...RELEASED },
		{ contentHash: 1, key: 1, kind: 1, name: 1, slug: 1, variant: 1 }
	).lean();
	return new Map(docs.map((doc) => [refId(doc.kind, doc.key), doc]));
};

const toChange = (row: HashRow): DiffChange => ({
	key: row.key,
	kind: row.kind as EntityKind,
	name: row.name,
	slug: row.slug,
	variant: row.variant ?? undefined,
});

/** Added, changed and removed released records between a version and the one before it. */
export async function diffVersion(
	gameVersion: string
): Promise<VersionDiff | undefined> {
	const versions = (await listVersions()).map((v) => v.gameVersion);
	const position = versions.indexOf(gameVersion);
	if (position < 0) {
		return;
	}
	const previousVersion = versions[position + 1];
	const current = await releasedHashes(gameVersion);
	if (!previousVersion) {
		return { added: [], changed: [], gameVersion, removed: [] };
	}
	const previous = await releasedHashes(previousVersion);
	const added: DiffChange[] = [];
	const changed: DiffChange[] = [];
	const removed: DiffChange[] = [];
	for (const [id, row] of current) {
		const before = previous.get(id);
		if (!before) {
			added.push(toChange(row));
		} else if (before.contentHash !== row.contentHash) {
			changed.push(toChange(row));
		}
	}
	for (const [id, row] of previous) {
		if (!current.has(id)) {
			removed.push(toChange(row));
		}
	}
	return { added, changed, gameVersion, previousVersion, removed };
}

export async function sitemapEntries(): Promise<SitemapEntry[]> {
	const version = await latestVersion();
	if (!version) {
		return [];
	}
	const docs = await GameEntityModel.find(
		{ gameVersion: version, ...RELEASED },
		{ kind: 1, slug: 1 }
	).lean();
	return docs.map((doc) => ({ kind: doc.kind as EntityKind, slug: doc.slug }));
}

/** Lean reads return BSON Binary for Buffer fields; this gives plain bytes for both. */
const toBytes = (value: unknown): Uint8Array | undefined => {
	if (value instanceof Uint8Array) {
		return value;
	}
	const inner = (value as { buffer?: unknown } | null)?.buffer;
	return inner instanceof Uint8Array ? inner : undefined;
};

/** Layout image of a released area; undefined for anything unreleased. */
export async function mapImage(
	kind: EntityKind,
	slug: string
): Promise<Uint8Array | undefined> {
	const version = await latestVersion();
	if (!version) {
		return;
	}
	const doc = await GameEntityModel.findOne(
		{ gameVersion: version, kind, slug, ...RELEASED },
		{ data: 1 }
	).lean();
	const scene = (doc?.data as { scene?: unknown; map?: unknown } | undefined)
		?.scene;
	const hasMap =
		(doc?.data as { map?: unknown } | undefined)?.map !== undefined;
	if (typeof scene !== "string" || !hasMap) {
		return;
	}
	const image = await MapImageModel.findOne({
		gameVersion: version,
		scene,
	}).lean();
	return image ? toBytes(image.png) : undefined;
}
