import { createHash } from "node:crypto";
import type { StoredArt } from "@mocodb/game-data/art";
import type {
	EntityData,
	EntityRef,
	GameEntity,
	Stat,
} from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";
import {
	cleanGameText,
	columnLabel,
	displayName,
	slugify,
} from "@mocodb/game-data/text";

import type { CellValue, CsvRow } from "../csv";

/** Entity before version bookkeeping (first and last seen) is filled in by the store. */
export type DraftEntity = Omit<
	GameEntity,
	"firstSeenVersion" | "lastSeenVersion" | "contentHash"
> & {
	/** Game art, set by the art linking step (not part of the content hash). */
	art?: StoredArt;
	searchText: string;
	contentHash: string;
};

export interface Release {
	released: boolean;
	rule: string;
}

interface DraftInput {
	data: EntityData;
	description?: string;
	descriptionKey?: string;
	/** Keep the name's capitals; otherwise one in capitals gets title case. */
	gameCase?: boolean;
	gameVersion: string;
	key: string;
	/** Extra words for search, such as the zone names an entity spawns in. */
	keywords?: string[];
	kind: EntityKind;
	name: string;
	nameKey?: string;
	refs?: EntityRef[];
	release: Release;
	/** Set to keep an older slug when the name changed (live links); else from name and variant. */
	slug?: string;
	stats?: Stat[];
	/** What tells this record apart from others with the same name (see same-names.ts). */
	variant?: string;
}

/** The object without its undefined fields, so stored data has no empty keys. */
export const defined = <T extends object>(value: T): T =>
	Object.fromEntries(
		Object.entries(value).filter(([, inner]) => inner !== undefined)
	) as T;

/** The same value with object keys in sorted order, at every depth. */
export const canonical = (value: unknown): unknown => {
	if (Array.isArray(value)) {
		return value.map(canonical);
	}
	if (typeof value === "object" && value !== null) {
		return Object.fromEntries(
			Object.entries(value)
				.sort(([a], [b]) => (a < b ? -1 : 1))
				.map(([key, inner]) => [key, canonical(inner)])
		);
	}
	return value;
};

/**
 * Hash of the visible content for the patch diff. Keys are sorted first, so
 * the hash only changes when the content does, not when the code builds the
 * same object in another key order.
 */
export const hashContent = (value: unknown): string =>
	createHash("sha1")
		.update(JSON.stringify(canonical(value)))
		.digest("hex");

type HashedFields = Pick<
	DraftEntity,
	"data" | "description" | "name" | "stats" | "variant"
>;

const entityHash = (entity: HashedFields): string =>
	hashContent({
		data: entity.data,
		description: entity.description,
		name: entity.name,
		stats: entity.stats,
		variant: entity.variant,
	});

/** Hashes a record again after a later build step added to its data. */
export function rehash(entity: DraftEntity): void {
	entity.contentHash = entityHash(entity);
}

export function draftEntity(input: DraftInput): DraftEntity {
	const name = input.gameCase
		? cleanGameText(input.name)
		: displayName(input.name);
	const description = input.description
		? cleanGameText(input.description)
		: undefined;
	const stats = input.stats ?? [];
	const refs = input.refs ?? [];
	const { variant } = input;
	return {
		contentHash: entityHash({
			data: input.data,
			description,
			name,
			stats,
			variant,
		}),
		data: input.data,
		description,
		descriptionKey: input.descriptionKey,
		gameVersion: input.gameVersion,
		key: input.key,
		kind: input.kind,
		name,
		nameKey: input.nameKey,
		refs,
		released: input.release.released,
		releaseRule: input.release.rule,
		searchText: [
			variant ? `${name} ${variant}` : name,
			input.key,
			description ?? "",
			...(input.keywords ?? []),
		]
			.join(" ")
			.toLowerCase(),
		slug:
			input.slug ?? (slugify(`${name} ${variant ?? ""}`) || slugify(input.key)),
		stats,
		variant,
	};
}

/**
 * Stats for the listed columns of a row, skipping empty cells. A column's
 * label is made from its name unless `labels` gives one.
 */
export function statsFrom(
	row: CsvRow | undefined,
	table: string,
	columns: readonly string[],
	labels: Readonly<Record<string, string>> = {}
): Stat[] {
	if (!row) {
		return [];
	}
	const stats: Stat[] = [];
	for (const column of columns) {
		const value: CellValue | undefined = row[column];
		if (value === undefined || value === "") {
			continue;
		}
		stats.push({
			label: labels[column] ?? columnLabel(column),
			source: `${table}.${column}`,
			value,
		});
	}
	return stats;
}

export const refKey = (ref: EntityRef): string => `${ref.kind}:${ref.key}`;
