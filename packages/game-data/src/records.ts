import type { GameEntity } from "./entity";
import type { EntityKind } from "./kinds";

/**
 * Stored record shapes of the game collections. The mongoose schemas in
 * packages/db are typed with these (`new Schema<Record>()`), never inferred.
 */

/** One game entity as it was in one game version (collection game_entities). */
export interface GameEntityRecord extends GameEntity {
	/** Lower-case name, key and keywords; only used by the search query. */
	searchText: string;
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
	/** Released records per kind; the only counts the API shows. */
	releasedCounts: KindCounts;
}

/** Layout image of one map scene (collection game_map_images). */
export interface MapImageRecord {
	gameVersion: string;
	png: Uint8Array;
	scene: string;
}
