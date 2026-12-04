import type { GameEntity, ResolvedRef, Stat } from "./entity";
import type { EntityKind } from "./kinds";

/** List item returned by the API; never contains unreleased records. */
export interface EntitySummary {
	description?: string;
	key: string;
	kind: EntityKind;
	name: string;
	slug: string;
	stats: Stat[];
}

export type EntityDetail = Omit<
	GameEntity,
	"released" | "contentHash" | "refs"
> & {
	refs: ResolvedRef[];
	/** Names and slugs of the released entities referenced inside `data`, by "kind:key". */
	linked: Record<string, ResolvedRef>;
	/** Images the page may show; only maps of released areas. */
	mapImageUrl?: string;
};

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
