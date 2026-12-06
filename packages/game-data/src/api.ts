import type { EntityArt } from "./art";
import type { GameEntity, MapMarker, ResolvedRef, Stat } from "./entity";
import type { EntityKind } from "./kinds";
import type { QuestlineDetails } from "./questline";
import type { StoryQuestData } from "./story-quest";
import type { MapZone } from "./zone";

/** One-URL art shortcuts on lists and details (see art.ts for the sizes). */
export interface ArtShortcuts {
	/** Wide scenic art, 640 px (areas, rifts, worlds). */
	coverUrl?: string;
	/** Square icon, 256 px. */
	iconUrl?: string;
}

/** List item returned by the API; never contains unreleased records. */
export interface EntitySummary extends ArtShortcuts {
	description?: string;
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
	slug: string;
	/** Unplaced markers of this record on the map: listed there, no pin. */
	unplaced: number;
	variant?: string;
}

export interface VersionInfo {
	contentVersion: string;
	counts: Partial<Record<EntityKind, number>>;
	gameVersion: string;
	importedAt: string;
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
	key: string;
	kind: EntityKind;
	name: string;
	slug: string;
	variant?: string;
}

export interface VersionDiff {
	added: DiffChange[];
	changed: DiffChange[];
	gameVersion: string;
	previousVersion?: string;
	removed: DiffChange[];
}

export type SearchResult = EntitySummary & { kindLabel: string };

export interface SitemapEntry {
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
