import type { ArtShortcutUrls, EntityArt, StillArt } from "./art";
import type { CardArt } from "./card-art";
import type { GameEntity, MapMarker, ResolvedRef, Stat } from "./entity";
import type { FieldChange } from "./field-diff";
import type { EntityKind } from "./kinds";
import type { QuestlineDetails } from "./questline";
import type { ChangeType } from "./records";
import type { SpawnRules } from "./spawn-rules";
import type { StoryQuestData } from "./story-quest";
import type { MapZone } from "./zone";

/** Art shortcuts on lists and details (see art.ts for the sizes). */
export type ArtShortcuts = ArtShortcutUrls;

/**
 * One way the game's files give out a cosmetic (CosmeticSource in entity.ts):
 * a sprint's free or premium track, a story quest, or a starter outfit.
 */
export type CosmeticWay =
	| "sprintFree"
	| "sprintPremium"
	| "starter"
	| "storyQuest";

/**
 * What the lists (GET /api/entities/:kind) are filtered and sorted by. Each
 * field is there only when the game's files say it. Search results have none.
 */
export interface ListFacts {
	/** Outfits, rides and weapon skins: the cosmetic set, such as "Bubble Rush". */
	collection?: string;
	/** Weapon skins: a golden variant. */
	golden?: true;
	/** Outfits, rides and weapon skins: Basic, Epic or Legendary. */
	rarity?: string;
	/** Outfits, rides and weapon skins: how the game gives it out. */
	sources?: CosmeticWay[];
	/** Weapon skins: the name of the weapon it is for. */
	weapon?: string;
	/** Areas, rifts and dojos: the world they are in. Creatures and events: every world they spawn in. */
	worlds?: string[];
}

/** List item returned by the API; never contains unreleased records. */
export interface EntitySummary extends ArtShortcuts, ListFacts {
	/**
	 * Questlines, story quests and campaigns only: the picture of their cards,
	 * game art of a record their data links (card-art.ts). Absent when none
	 * of those has art: the card is then a text tile.
	 */
	cardArt?: CardArt;
	description?: string;
	/**
	 * Dojos only: the creature it is fought against, whose 3D still is the
	 * dojo's picture in lists, as a dojo has no art of its own. Its first boss
	 * with a still, else its first monster with one; always a released record.
	 */
	foe?: Pick<ResolvedRef, "key" | "kind" | "name" | "slug"> & {
		still: NonNullable<ResolvedRef["still"]>;
	};
	key: string;
	kind: EntityKind;
	name: string;
	slug: string;
	stats: Stat[];
	/** Tells apart records with the same name, for example "Tier 2". */
	variant?: string;
}

export type EntityDetail = Omit<
	GameEntity,
	"released" | "contentHash" | "refs"
> &
	ArtShortcuts & {
		/** Game art of this record in every size. */
		art?: EntityArt;
		refs: ResolvedRef[];
		/** Names and slugs of the released entities referenced inside `data`, by "kind:key". */
		linked: Record<string, ResolvedRef>;
		/**
		 * Top-down map base of an area or rift (WebP). It covers the whole tile
		 * grid: (0, 0) to (data.map.width, data.map.height) tiles, see `art.map`.
		 */
		mapArtUrl?: string;
		/** Images the page may show; only maps of released areas. */
		mapImageUrl?: string;
		/**
		 * Set when the record is not released in the latest version: the first
		 * version without it. The record is then shown as it was in its last
		 * released version (`gameVersion`).
		 */
		removedInVersion?: string;
	};

/** A marker in the light form of GET /api/markers/:kind/:slug. */
export type LightMarker = Pick<
	MapMarker,
	"id" | "label" | "layer" | "unplaced" | "x" | "y"
> & {
	ref?: ResolvedRef;
};

/** A zone in the light form of GET /api/markers/:kind/:slug: its shape and name, no stats. */
export type LightZone = Pick<
	MapZone,
	"center" | "circle" | "id" | "kind" | "label" | "marker" | "rings" | "room"
>;

export interface AreaMarkers {
	height: number;
	markers: LightMarker[];
	pixelsPerTile?: number;
	width: number;
	/** Areas with a real shape (zone.ts); empty when the map has none. */
	zones: LightZone[];
}

/** One area or rift where a monster, boss or event spawns (GET /api/spawns). */
export interface SpawnArea {
	coverUrl?: string;
	kind: EntityKind;
	/** Markers with a place on the map (unplaced ones are left out). */
	markerIds: string[];
	markers: number;
	name: string;
	/** The spots that come back on a timer; absent when none does (spawn-rules.ts). */
	rules?: SpawnRules;
	slug: string;
	/** Unplaced markers of this record on the map: listed there, no pin. */
	unplaced: number;
	variant?: string;
}

/** Added, changed and removed released records against the version before. */
export type ChangeCounts = Record<ChangeType, number>;

export interface VersionInfo {
	/** Absent for the oldest version, which has nothing to compare with. */
	changes?: ChangeCounts;
	contentVersion: string;
	counts: Partial<Record<EntityKind, number>>;
	gameVersion: string;
	importedAt: string;
	/** The version just below this one, by number. */
	previousVersion?: string;
	/** Store release day (YYYY-MM-DD), when known. Never a guess. */
	releasedAt?: string;
}

/** GET /api/status: the live game version and the update job's last check. */
export interface StatusInfo {
	/** Last successful store check of the update job; null before the first. */
	checkedAt: string | null;
	contentVersion: string;
	gameVersion: string;
	/** Store version seen by the last check. */
	storeVersion?: string;
	/** When the live version was imported. */
	updatedAt: string;
	/** Newer store version whose game file has not arrived yet. */
	waitingFor?: string;
}

export interface DiffChange {
	/** Field changes of a changed record; absent for added and removed ones. */
	fields?: FieldChange[];
	/** Square 2D icon of the record, 256 px, when it has one. */
	iconUrl?: string;
	key: string;
	kind: EntityKind;
	/** Field changes left out of `fields` (more than 200 in one record). */
	moreFields?: number;
	name: string;
	/** Slug of the record's page; for a removed record its last page. */
	slug: string;
	/** Still of the record's 3D model, when it has one. */
	still?: StillArt;
	variant?: string;
}

export interface VersionDiff {
	added: DiffChange[];
	changed: DiffChange[];
	gameVersion: string;
	/** Names and slugs of the records referenced in field changes, by "kind:key". */
	linked: Record<string, ResolvedRef>;
	previousVersion?: string;
	releasedAt?: string;
	removed: DiffChange[];
}

/** One version in which a record was added, changed or removed. */
export interface HistoryEntry {
	fields: FieldChange[];
	gameVersion: string;
	moreFields: number;
	releasedAt?: string;
	type: ChangeType;
}

/** GET /api/entities/:kind/:slug/history */
export interface EntityHistory {
	/** Newest first. */
	entries: HistoryEntry[];
	/** First version in which the record was released. */
	firstVersion: string;
	key: string;
	kind: EntityKind;
	/** Names and slugs of the records referenced in field changes, by "kind:key". */
	linked: Record<string, ResolvedRef>;
	name: string;
	/** Set when the record is not released in the latest version. */
	removedInVersion?: string;
	/**
	 * True when `firstVersion` is the oldest version Megacharged has read, so the
	 * record may well be older than that.
	 */
	sinceOrEarlier: boolean;
}

export type SearchResult = EntitySummary & {
	kindLabel: string;
	/**
	 * How well it matched the query (search.ts `searchScore`), lower is
	 * better; equal for equally good matches.
	 */
	match?: number;
};

export interface SitemapEntry {
	/** API path of the picture on top of the record's page (recordPagePicture in art.ts), when it has one. */
	image?: string;
	kind: EntityKind;
	slug: string;
}

/** One released quest record in GET /api/quests, with its steps. */
export interface QuestListItem<TData> {
	data: TData;
	key: string;
	/** Names and slugs of the released records referenced inside `data`, by "kind:key". */
	linked: Record<string, ResolvedRef>;
	name: string;
	slug: string;
	/** Tells apart quests with the same name, for example "Variation 2". */
	variant?: string;
}

/** One released story quest in GET /api/quests. */
export type StoryQuestItem = QuestListItem<StoryQuestData>;

/** One released questline in GET /api/quests. */
export type QuestlineItem = QuestListItem<QuestlineDetails>;

/** Map pictures of a released area, rift or dojo that a story quest names. */
export interface StoryQuestMap {
	/** Top-down map base (WebP), the same as `mapArtUrl` of the record. */
	mapArtUrl?: string;
	/** Layout image (PNG), the same as `mapImageUrl` of the record. */
	mapImageUrl?: string;
}

/** GET /api/quests: released story quests and questlines, filtered by campaign or area. */
export interface StoryQuestList {
	/**
	 * Map pictures of the places in `quests` (QuestLocCond, QuestMapReward,
	 * UnlockDailyMissionsFor) and of the areas in `questlines`, by "kind:key";
	 * a place without any map is absent.
	 */
	maps: Record<string, StoryQuestMap>;
	/** Released questlines by name; the data gives no play order. */
	questlines: QuestlineItem[];
	/** Released story quests by OrderNumber, then name. */
	quests: StoryQuestItem[];
}
