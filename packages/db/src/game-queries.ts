import type {
	EntityDetail,
	EntitySummary,
	SearchResult,
	SitemapEntry,
} from "@mocodb/game-data/api";
import {
	type ArtFileSets,
	artShortcuts,
	entityArt,
	type StillArt,
} from "@mocodb/game-data/art";
import type {
	EntityRef,
	QuestlineData,
	ResolvedRef,
} from "@mocodb/game-data/entity";
import { type EntityKind, KIND_INFO } from "@mocodb/game-data/kinds";
import {
	collectRefs,
	refId,
	stripUnreleased,
} from "@mocodb/game-data/public-view";
import {
	legacyQuestline,
	type QuestlineDetails,
} from "@mocodb/game-data/questline";
import type { GameEntityRecord } from "@mocodb/game-data/records";
import { rankSearch, searchWords } from "@mocodb/game-data/search";
import { oldestFirst } from "@mocodb/game-data/versions";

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
const RELEASED = { released: true } as const;

/**
 * Versions readers may see. An import marks its version live in its last
 * write; records from before the field existed count as live.
 */
export const LIVE_VERSION = { live: { $ne: false } } as const;

/** Every live game version, oldest first by version number. */
export async function versionNumbers(): Promise<string[]> {
	return oldestFirst(
		await GameVersionModel.distinct("gameVersion", LIVE_VERSION)
	);
}

export async function latestVersion(): Promise<string | undefined> {
	return (await versionNumbers()).at(-1);
}

export type ReleasedIndex = Map<
	string,
	{
		iconUrl?: string;
		name: string;
		slug: string;
		still?: StillArt;
		variant?: string;
	}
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

/** Kinds without art of their own whose list items carry their lead creature. */
const FOE_KINDS: ReadonlySet<string> = new Set<EntityKind>(["dojo"]);

/** What `foe` is picked from, on top of SUMMARY_FIELDS: two short lists of references. */
const FOE_FIELDS = { "data.bosses": 1, "data.monsters": 1 } as const;

const refsIn = (value: unknown): EntityRef[] =>
	Array.isArray(value)
		? value.filter(
				(ref): ref is EntityRef =>
					typeof ref?.key === "string" && typeof ref?.kind === "string"
			)
		: [];

/**
 * The creature a dojo is fought against, for its picture in lists: its first
 * boss with a 3D still, else its first monster with one. Only released
 * records are in `index`, so nothing unreleased is named.
 */
export function leadFoe(
	data: unknown,
	index: ReleasedIndex
): EntitySummary["foe"] {
	const { bosses, monsters } = (data ?? {}) as {
		bosses?: unknown;
		monsters?: unknown;
	};
	for (const ref of [...refsIn(bosses), ...refsIn(monsters)]) {
		const hit = index.get(refId(ref.kind, ref.key));
		if (hit?.still) {
			return {
				key: ref.key,
				kind: ref.kind,
				name: hit.name,
				slug: hit.slug,
				still: hit.still,
			};
		}
	}
}

/** List items, each dojo with its lead creature picked from its `data`. */
async function withFoes(
	items: { data?: unknown; summary: EntitySummary }[],
	gameVersion: string
): Promise<EntitySummary[]> {
	const index = items.some(({ summary }) => FOE_KINDS.has(summary.kind))
		? await releasedIndex(gameVersion)
		: undefined;
	return items.map(({ data, summary }) => {
		const foe =
			index && FOE_KINDS.has(summary.kind) ? leadFoe(data, index) : undefined;
		return foe ? { ...summary, foe } : summary;
	});
}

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
		{
			"art.icon.files": 1,
			"art.still": 1,
			key: 1,
			kind: 1,
			name: 1,
			slug: 1,
			variant: 1,
		}
	).lean();
	return new Map(
		docs.map((doc) => {
			const { iconUrl, still } = shortcutsOf(doc);
			return [
				refId(doc.kind, doc.key),
				{
					iconUrl,
					name: doc.name,
					slug: doc.slug,
					still,
					variant: doc.variant ?? undefined,
				},
			];
		})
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
		{ ...SUMMARY_FIELDS, ...FOE_FIELDS }
	).lean();
	const items = await withFoes(
		docs.map((doc) => ({ data: doc.data, summary: toSummary(doc) })),
		version
	);
	return items.sort(byNameAndVariant);
}

export const mapImagePath = (kind: EntityKind, slug: string): string =>
	`/api/maps/${kind}/${slug}.png`;

/** A stored record as the detail routes read it. */
export type DetailDoc = Pick<
	GameEntityRecord,
	| "art"
	| "data"
	| "description"
	| "descriptionKey"
	| "firstSeenVersion"
	| "gameVersion"
	| "key"
	| "kind"
	| "lastSeenVersion"
	| "name"
	| "nameKey"
	| "refs"
	| "releaseRule"
	| "slug"
	| "stats"
	| "variant"
>;

/** The released record of one kind with this slug in one version, if any. */
export const findReleased = (
	kind: EntityKind,
	slug: string,
	gameVersion: string
): Promise<DetailDoc | null> =>
	GameEntityModel.findOne({
		gameVersion,
		kind,
		slug,
		...RELEASED,
	}).lean<DetailDoc>();

/**
 * The API's view of one stored record: references to records missing from
 * `index` (the released records of its version) are gone.
 */
export function entityDetail(
	doc: DetailDoc,
	index: ReleasedIndex
): EntityDetail {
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

export async function getEntity(
	kind: EntityKind,
	slug: string,
	gameVersion?: string
): Promise<EntityDetail | undefined> {
	const version = await resolveVersion(gameVersion);
	if (!version) {
		return;
	}
	const doc = await findReleased(kind, slug, version);
	return doc ? entityDetail(doc, await releasedIndex(version)) : undefined;
}

/**
 * The released records a query finds, best match first (see
 * `@mocodb/game-data/search`). The words of every released record are read,
 * as a name typed a letter off cannot be looked up by a database pattern;
 * only the best ones are then read in full.
 */
export async function searchEntities(
	query: string,
	gameVersion?: string
): Promise<SearchResult[]> {
	const version = await resolveVersion(gameVersion);
	if (!version || searchWords(query).length === 0) {
		return [];
	}
	const words = await GameEntityModel.find(
		{ gameVersion: version, ...RELEASED },
		{ name: 1, searchText: 1, variant: 1 }
	).lean();
	const best = rankSearch(
		query,
		words.map((doc) => ({
			id: String(doc._id),
			name: doc.name,
			text: doc.searchText,
			variant: doc.variant ?? undefined,
		}))
	).slice(0, SEARCH_LIMIT);
	if (best.length === 0) {
		return [];
	}
	const docs = await GameEntityModel.find(
		{ _id: { $in: best.map((hit) => hit.id) } },
		{ ...SUMMARY_FIELDS, ...FOE_FIELDS }
	).lean();
	const byId = new Map(docs.map((doc) => [String(doc._id), doc]));
	const ranked = best.flatMap((hit) => {
		const doc = byId.get(hit.id);
		return doc
			? [{ data: doc.data, summary: toSummary({ ...doc, stats: [] }) }]
			: [];
	});
	return (await withFoes(ranked, version)).map((summary) => ({
		...summary,
		kindLabel: KIND_INFO[summary.kind].label,
	}));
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
