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
import type {
	EntityRef,
	QuestlineData,
	ResolvedRef,
} from "@mocodb/game-data/entity";
import {
	type EntityKind,
	isEntityKind,
	KIND_INFO,
	lineageId,
} from "@mocodb/game-data/kinds";
import {
	legacyQuestline,
	type QuestlineDetails,
} from "@mocodb/game-data/questline";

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

export const compareVersions = (a: string, b: string): number => {
	const pa = a.split(".").map(Number);
	const pb = b.split(".").map(Number);
	for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
		const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
		if (diff !== 0) {
			return diff;
		}
	}
	return 0;
};

/**
 * Versions readers may see. An import marks its version live in its last
 * write; records from before the field existed count as live.
 */
export const LIVE_VERSION = { live: { $ne: false } } as const;

/** Live versions, newest first. */
export async function listVersions(): Promise<VersionInfo[]> {
	const versions = await GameVersionModel.find(LIVE_VERSION).lean();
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

/** "kind:key", the id of a record in `linked` and in the released index. */
export const refId = (kind: string, key: string): string => `${kind}:${key}`;

export type ReleasedIndex = Map<
	string,
	{ iconUrl?: string; name: string; slug: string; variant?: string }
>;

/** Projection of what a list item needs. */
const SUMMARY_FIELDS = {
	"art.cover.files": 1,
	"art.icon.files": 1,
	"art.model.file": 1,
	"art.still": 1,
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
export const byNameAndVariant = (
	a: { name: string; variant?: string },
	b: { name: string; variant?: string }
): number =>
	a.name.localeCompare(b.name) ||
	(a.variant ?? "").localeCompare(b.variant ?? "", undefined, {
		numeric: true,
	});

const asRef = (value: unknown): EntityRef | undefined => {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return;
	}
	const { kind, key } = value as Record<string, unknown>;
	if (
		typeof kind === "string" &&
		isEntityKind(kind) &&
		typeof key === "string"
	) {
		return { key, kind };
	}
};

/** Keys whose reference makes the whole containing object about that entity. */
const OWNER_KEYS = ["ref", "area", "from", "to"] as const;

/** Removes every reference to an unreleased entity, and objects that are about one. */
export function stripUnreleased(value: unknown, index: ReleasedIndex): unknown {
	const releasedRef = (ref: EntityRef): boolean =>
		index.has(refId(ref.kind, ref.key));
	const aboutUnreleased = (item: unknown): boolean => {
		const self = asRef(item);
		if (self) {
			return !releasedRef(self);
		}
		if (typeof item !== "object" || item === null) {
			return false;
		}
		return OWNER_KEYS.some((key) => {
			const ref = asRef((item as Record<string, unknown>)[key]);
			return ref !== undefined && !releasedRef(ref);
		});
	};
	if (Array.isArray(value)) {
		return value
			.filter((item) => !aboutUnreleased(item))
			.map((item) => stripUnreleased(item, index));
	}
	if (typeof value === "object" && value !== null) {
		const out: Record<string, unknown> = {};
		for (const [key, inner] of Object.entries(value)) {
			if (aboutUnreleased(inner)) {
				continue;
			}
			out[key] = stripUnreleased(inner, index);
		}
		return out;
	}
	return value;
}

function collectRefs(value: unknown, visit: (ref: EntityRef) => void): void {
	const ref = asRef(value);
	if (ref) {
		visit(ref);
		return;
	}
	if (Array.isArray(value)) {
		for (const item of value) {
			collectRefs(item, visit);
		}
	} else if (typeof value === "object" && value !== null) {
		for (const inner of Object.values(value)) {
			collectRefs(inner, visit);
		}
	}
}

/**
 * Embedded data without its references to unreleased records, and the
 * names and slugs of the released records it still references, by "kind:key".
 */
export function linkData<T>(
	value: T,
	index: ReleasedIndex
): { data: T; linked: Record<string, ResolvedRef> } {
	const data = stripUnreleased(value, index) as T;
	const linked: Record<string, ResolvedRef> = {};
	collectRefs(data, (ref) => {
		const id = refId(ref.kind, ref.key);
		const hit = index.get(id);
		if (hit) {
			linked[id] = { ...ref, ...hit };
		}
	});
	return { data, linked };
}

/** The asked version when it is live, else undefined; the latest live one when none is asked. */
export async function resolveVersion(
	gameVersion?: string
): Promise<string | undefined> {
	if (gameVersion === undefined) {
		return await latestVersion();
	}
	const live = await GameVersionModel.exists({ gameVersion, ...LIVE_VERSION });
	return live ? gameVersion : undefined;
}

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
	// Questlines keep their plain form here; GET /api/quests gives the rich one.
	const stored =
		doc.kind === "questline"
			? legacyQuestline(doc.data as QuestlineDetails | QuestlineData, (ref) =>
					index.has(refId(ref.kind, ref.key))
				)
			: doc.data;
	const { data, linked } = linkData(stored as EntityDetail["data"], index);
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

/** Released records of a version by lineage id, so a scene that moved kind is "changed". */
const releasedHashes = async (
	gameVersion: string
): Promise<Map<string, HashRow>> => {
	const docs = await GameEntityModel.find(
		{ gameVersion, ...RELEASED },
		{ contentHash: 1, key: 1, kind: 1, name: 1, slug: 1, variant: 1 }
	).lean();
	return new Map(docs.map((doc) => [lineageId(doc), doc]));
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
