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
	type PagePictureArt,
	recordPagePicture,
	type StillArt,
} from "@mocodb/game-data/art";
import {
	CARD_ART_KINDS,
	type CardArt,
	type CardArtHit,
	type CardArtMarker,
	cardArtCandidates,
	encounterFoes,
	pickCardArt,
	questEncounters,
} from "@mocodb/game-data/card-art";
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
import {
	rankSearchScored,
	type SearchCandidate,
	searchWords,
} from "@mocodb/game-data/search";
import { oldestFirst } from "@mocodb/game-data/versions";

import { FACT_FIELDS, listFacts, worldIndex } from "./list-facts";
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

/**
 * What `foe` and `cardArt` are picked from, on top of SUMMARY_FIELDS: the
 * short lists of references a dojo, questline, story quest or campaign has.
 */
const FOE_FIELDS = {
	"data.areas.area": 1,
	"data.areas.key": 1,
	"data.areas.kind": 1,
	"data.bosses": 1,
	"data.monsters": 1,
	"data.steps.chatCharacter.ref": 1,
	"data.steps.objectives.markerId": 1,
	"data.steps.objectives.type": 1,
	"data.steps.place.area": 1,
	"data.steps.quests.questLocCond.area": 1,
	"data.steps.quests.questMapReward.area": 1,
	"data.steps.quests.questMonsterCond.ref": 1,
	"data.steps.reward.ref": 1,
	"data.steps.unlockDailyMissionsFor.area": 1,
} as const;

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

interface ListDoc {
	data?: unknown;
	summary: EntitySummary;
}

/**
 * The card pictures of questlines, story quests and campaigns, by
 * "kind:key" (@mocodb/game-data/card-art): the creatures of the encounters
 * their steps send the player to come from those places' maps, then each
 * candidate's art from the released records of the version.
 */
async function cardArts(
	items: ListDoc[],
	gameVersion: string
): Promise<Map<string, CardArt>> {
	const out = new Map<string, CardArt>();
	if (items.length === 0) {
		return out;
	}
	const encounters = items.map(({ data }) => questEncounters(data));
	const mapKeys = [...new Set(encounters.flat().map((link) => link.place.key))];
	const maps =
		mapKeys.length > 0
			? await GameEntityModel.find(
					{ gameVersion, key: { $in: mapKeys }, ...RELEASED },
					{
						"data.map.markers.id": 1,
						"data.map.markers.ref": 1,
						key: 1,
						kind: 1,
					}
				).lean()
			: [];
	const markersOf = new Map(
		maps.map((doc) => [
			refId(doc.kind, doc.key),
			(doc.data as { map?: { markers?: CardArtMarker[] } } | undefined)?.map
				?.markers ?? [],
		])
	);
	const candidates = items.map(({ data, summary }, index) => {
		const foes = (encounters[index] ?? []).flatMap((link) =>
			encounterFoes(
				link.markerId,
				markersOf.get(refId(link.place.kind, link.place.key)) ?? []
			)
		);
		return cardArtCandidates(summary.kind, data, foes);
	});
	const wanted = [
		...new Set(
			candidates.flatMap((sets) =>
				Object.values(sets).flatMap((refs) => refs.map((ref) => ref.key))
			)
		),
	];
	const docs =
		wanted.length > 0
			? await GameEntityModel.find(
					{ gameVersion, key: { $in: wanted }, ...RELEASED },
					{
						"art.cover.files": 1,
						"art.icon.files": 1,
						"art.still": 1,
						key: 1,
						kind: 1,
						name: 1,
						slug: 1,
					}
				).lean()
			: [];
	const hits = new Map<string, CardArtHit>(
		docs.map((doc) => {
			const { coverUrl, iconUrl, still } = shortcutsOf(doc);
			return [
				refId(doc.kind, doc.key),
				{ coverUrl, iconUrl, name: doc.name, slug: doc.slug, still },
			];
		})
	);
	for (const [index, { summary }] of items.entries()) {
		const sets = candidates[index];
		const art =
			sets && pickCardArt(sets, (ref) => hits.get(refId(ref.kind, ref.key)));
		if (art) {
			out.set(refId(summary.kind, summary.key), art);
		}
	}
	return out;
}

/**
 * List items, each dojo with its lead creature picked from its `data`, and
 * each questline, story quest and campaign with its card picture.
 */
async function withFoes(
	items: ListDoc[],
	gameVersion: string
): Promise<EntitySummary[]> {
	const index = items.some(({ summary }) => FOE_KINDS.has(summary.kind))
		? await releasedIndex(gameVersion)
		: undefined;
	const cards = await cardArts(
		items.filter(({ summary }) => CARD_ART_KINDS.has(summary.kind)),
		gameVersion
	);
	return items.map(({ data, summary }) => {
		const foe =
			index && FOE_KINDS.has(summary.kind) ? leadFoe(data, index) : undefined;
		const cardArt = cards.get(refId(summary.kind, summary.key));
		return {
			...summary,
			...(foe ? { foe } : {}),
			...(cardArt ? { cardArt } : {}),
		};
	});
}

const shortcutsOf = (doc: {
	art?: ArtFileSets | null;
	kind: string;
	slug: string;
}) => artShortcuts(doc.kind as EntityKind, doc.slug, doc.art ?? undefined);

interface RememberedIndex {
	/** When its reading began. */
	at: number;
	index: Promise<ReleasedIndex>;
	/** The read that will replace it, while one runs. */
	refresh?: Promise<void>;
}

/** The remembered indexes by version, once `rememberReleasedIndexes` ran. */
interface IndexMemory {
	entries: Map<string, RememberedIndex>;
	now: () => number;
	/** How long past `ttlMs` an index is still handed out while a new one is read. */
	staleMs: number;
	ttlMs: number;
}

let indexMemory: IndexMemory | undefined;

/**
 * Remembers each version's index for `ttlMs`, so a page does not read every
 * record of the version again. Off by default: an import writes records and
 * reads them back, and must see what it just wrote. Only the API server turns
 * it on; 0 turns it off again. For `staleMs` after that nobody waits either:
 * the old index answers while the new one is read.
 */
export function rememberReleasedIndexes(
	ttlMs: number,
	{ now = Date.now, staleMs = 0 }: { now?: () => number; staleMs?: number } = {}
): void {
	indexMemory =
		ttlMs > 0 ? { entries: new Map(), now, staleMs, ttlMs } : undefined;
}

/**
 * Every released record of a version by reference id. Callers share the map
 * and must not change it.
 */
export function releasedIndex(gameVersion: string): Promise<ReleasedIndex> {
	if (!indexMemory) {
		return readReleasedIndex(gameVersion);
	}
	const { entries, now, staleMs, ttlMs } = indexMemory;
	const at = now();
	const known = entries.get(gameVersion);
	if (known && at - known.at < ttlMs) {
		return known.index;
	}
	if (known && at - known.at < ttlMs + staleMs) {
		refreshIndex(known, gameVersion, now);
		return known.index;
	}
	// Versions nobody asks for any more do not stay in memory.
	for (const [version, old] of entries) {
		if (at - old.at >= ttlMs + staleMs) {
			entries.delete(version);
		}
	}
	const entry: RememberedIndex = { at, index: readReleasedIndex(gameVersion) };
	entries.set(gameVersion, entry);
	entry.index.catch(() => {
		if (entries.get(gameVersion) === entry) {
			entries.delete(gameVersion);
		}
	});
	return entry.index;
}

/** Reads an index again behind the answers, one read at a time; a failed read keeps the old one. */
function refreshIndex(
	entry: RememberedIndex,
	gameVersion: string,
	now: () => number
): void {
	if (entry.refresh) {
		return;
	}
	const at = now();
	entry.refresh = readReleasedIndex(gameVersion)
		.then(
			(index) => {
				entry.at = at;
				entry.index = Promise.resolve(index);
			},
			() => undefined
		)
		.finally(() => {
			entry.refresh = undefined;
		});
}

async function readReleasedIndex(gameVersion: string): Promise<ReleasedIndex> {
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
	const [docs, worlds] = await Promise.all([
		GameEntityModel.find(
			{ gameVersion: version, kind, ...RELEASED },
			{ ...SUMMARY_FIELDS, ...FOE_FIELDS, ...FACT_FIELDS }
		).lean(),
		worldIndex(kind, version),
	]);
	const items = await withFoes(
		docs.map((doc) => ({
			data: doc.data,
			summary: { ...toSummary(doc), ...listFacts(kind, doc.data, worlds) },
		})),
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

/** The words of every released record of one game version, to search in. */
export interface SearchIndex {
	candidates: (SearchCandidate & { id: string })[];
	version: string;
}

/**
 * What a search looks through. Every record's words are read, as a name typed
 * a letter off cannot be looked up by a database pattern. That is the slow
 * part of a search and the same for all of them, so the API keeps it for a
 * minute (apps/server/src/routes/game.ts).
 */
export async function searchIndex(): Promise<SearchIndex | undefined> {
	const version = await latestVersion();
	if (!version) {
		return;
	}
	const words = await GameEntityModel.find(
		{ gameVersion: version, ...RELEASED },
		{ key: 1, kind: 1, name: 1, searchText: 1, variant: 1 }
	).lean();
	return {
		candidates: words.map((doc) => ({
			id: String(doc._id),
			key: `${doc.kind}:${doc.key}`,
			name: doc.name,
			text: doc.searchText,
			variant: doc.variant ?? undefined,
		})),
		version,
	};
}

/**
 * The released records a query finds, best match first (see
 * `@mocodb/game-data/search`). Only the best ones are read in full, and a
 * record hidden since the index was made is left out.
 */
export async function searchEntities(
	query: string,
	getIndex: () => Promise<SearchIndex | undefined> = searchIndex
): Promise<SearchResult[]> {
	if (searchWords(query).length === 0) {
		return [];
	}
	const known = await getIndex();
	if (!known) {
		return [];
	}
	const { candidates, version } = known;
	const best = rankSearchScored(query, candidates).slice(0, SEARCH_LIMIT);
	if (best.length === 0) {
		return [];
	}
	const docs = await GameEntityModel.find(
		{ _id: { $in: best.map((hit) => hit.candidate.id) }, ...RELEASED },
		{ ...SUMMARY_FIELDS, ...FOE_FIELDS }
	).lean();
	const byId = new Map(docs.map((doc) => [String(doc._id), doc]));
	const scores: number[] = [];
	const ranked = best.flatMap((hit) => {
		const doc = byId.get(hit.candidate.id);
		if (!doc) {
			return [];
		}
		scores.push(hit.score);
		return [{ data: doc.data, summary: toSummary({ ...doc, stats: [] }) }];
	});
	return (await withFoes(ranked, version)).map((summary, index) => ({
		...summary,
		kindLabel: KIND_INFO[summary.kind].label,
		match: scores[index],
	}));
}

export async function sitemapEntries(): Promise<SitemapEntry[]> {
	const version = await latestVersion();
	if (!version) {
		return [];
	}
	const docs = await GameEntityModel.find(
		{ gameVersion: version, ...RELEASED },
		{
			"art.cover.files": 1,
			"art.icon.files": 1,
			"art.model.bytes": 1,
			"art.model.file": 1,
			"art.still": 1,
			kind: 1,
			slug: 1,
		}
	).lean();
	return docs.map((doc) => {
		const kind = doc.kind as EntityKind;
		const image = recordPagePicture(
			kind,
			doc.slug,
			(doc.art ?? undefined) as PagePictureArt | undefined
		);
		return image ? { image, kind, slug: doc.slug } : { kind, slug: doc.slug };
	});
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
	// Only its scene and that it has a map: a whole map is hundreds of KB, and
	// reading one for every picture held up every other answer.
	const doc = await GameEntityModel.findOne(
		{ gameVersion: version, kind, slug, ...RELEASED },
		{ "data.map.width": 1, "data.scene": 1 }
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
