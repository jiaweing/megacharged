import type { EntityArt } from "./art";
import type { GameEntity, MapMarker, ResolvedRef, Stat } from "./entity";
import type { FieldChange } from "./field-diff";
import type { EntityKind } from "./kinds";
import type { ChangeType } from "./records";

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

export interface AreaMarkers {
	height: number;
	markers: LightMarker[];
	pixelsPerTile?: number;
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

export interface DiffChange {
	/** Field changes of a changed record; absent for added and removed ones. */
	fields?: FieldChange[];
	key: string;
	kind: EntityKind;
	/** Field changes left out of `fields` (more than 200 in one record). */
	moreFields?: number;
	name: string;
	/** Slug of the record's page; for a removed record its last page. */
	slug: string;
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
	 * True when `firstVersion` is the oldest version mocodb has read, so the
	 * record may well be older than that.
	 */
	sinceOrEarlier: boolean;
}

export type SearchResult = EntitySummary & { kindLabel: string };

export interface SitemapEntry {
	kind: EntityKind;
	slug: string;
}
