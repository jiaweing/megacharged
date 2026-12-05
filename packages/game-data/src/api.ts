import type { EntityArt } from "./art";
import type { CampaignPlace } from "./campaign-map";
import type { GameEntity, MapMarker, ResolvedRef, Stat } from "./entity";
import type { EntityKind } from "./kinds";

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

export interface AreaMarkers {
	height: number;
	markers: LightMarker[];
	pixelsPerTile?: number;
	width: number;
}

/** One area on the campaign map of GET /api/markers/campaign/:slug. */
export interface CampaignMapArea extends CampaignPlace {
	/** Top-down map base of the area (WebP); it covers the area's place. */
	mapArtUrl?: string;
	/** Layout image of the area; it covers the area's place. */
	mapImageUrl?: string;
	ref: ResolvedRef;
}

/** A marker on the campaign map, in campaign map tiles; `area` is its area's slug. */
export type CampaignMarker = LightMarker & { area: string };

/** GET /api/markers/campaign/:slug: every released area's markers on one map. */
export interface CampaignMarkers {
	areas: CampaignMapArea[];
	height: number;
	markers: CampaignMarker[];
	width: number;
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
