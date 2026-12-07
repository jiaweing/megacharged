import type { StoredArt, StoredArtImage, UiArtGroup } from "./art";
import type { GameEntity } from "./entity";
import type { FieldChange } from "./field-diff";
import type { EntityKind } from "./kinds";

/**
 * Stored record shapes of the game collections. The mongoose schemas in
 * packages/db are typed with these (`new Schema<Record>()`), never inferred.
 */

/** One game entity as it was in one game version (collection game_entities). */
export interface GameEntityRecord extends GameEntity {
	/** Game art files of this record (not part of the content hash). */
	art?: StoredArt;
	/** Lower-case name, key and keywords; only used by the search query. */
	searchText: string;
}

/** A map glyph, currency or world icon of one game version (collection game_ui_art). */
export interface UiArtRecord {
	art: StoredArtImage;
	gameVersion: string;
	group: UiArtGroup;
	label: string;
	name: string;
}

export type KindCounts = Partial<Record<EntityKind, number>>;

/** One imported game version (collection game_versions). */
export interface GameVersionRecord {
	/** Content fingerprint version, for example 14.4.0.1. */
	contentVersion: string;
	/** Records per kind, released or not. */
	counts: KindCounts;
	gameVersion: string;
	importedAt: Date;
	/** Hash of the built records and the art manifest; equal means "identical". */
	importHash?: string;
	/**
	 * False while an import of this version is still being written. Readers
	 * ignore a version that is not live; records without the field are live.
	 */
	live?: boolean;
	/** Store release day, when `import.ts --released` gave one. */
	releasedAt?: Date;
	/** Released records per kind; the only counts the API shows. */
	releasedCounts: KindCounts;
	/** Game files the extractor could not read. */
	unreadableFiles?: number;
}

export const CHANGE_TYPES = ["added", "changed", "removed"] as const;
export type ChangeType = (typeof CHANGE_TYPES)[number];

/**
 * One released record whose public view differs between a version and the
 * version before it by number (collection game_changes). Written by the
 * importer from game_entities; the API reads the version history from here.
 */
export interface GameChangeRecord {
	/** Field changes; empty for added and removed records. */
	fields: FieldChange[];
	gameVersion: string;
	key: string;
	kind: EntityKind;
	/** Field changes left out when there are more than 200; 0 otherwise. */
	moreFields: number;
	/** Name in this version (in the version before for a removed record). */
	name: string;
	/** The version just below `gameVersion` that it is compared with. */
	previousVersion: string;
	/** Slug of the record's page, as in `name`. */
	slug: string;
	type: ChangeType;
	variant?: string;
}

/** Layout image of one map scene (collection game_map_images). */
export interface MapImageRecord {
	gameVersion: string;
	png: Uint8Array;
	scene: string;
}
