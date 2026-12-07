import type { GameEntity } from "./entity";
import { diffPublicViews } from "./field-diff";
import { lineageId } from "./kinds";
import {
	type PublicSource,
	publicView,
	type ReleasedIds,
	refId,
} from "./public-view";
import type { ChangeType, GameChangeRecord } from "./records";

/**
 * Pure part of the version history: which released records of a version were
 * added, changed or removed against the version before it (by version number),
 * with their field changes. The importer feeds it stored records and writes
 * the result to game_changes; nothing here reads a database or a clock.
 */

/** Field changes kept per record; the rest are counted in `moreFields`. */
export const MAX_FIELDS_PER_CHANGE = 200;

/** What the change computation needs of one stored record. */
export type ChangeSource = PublicSource &
	Pick<GameEntity, "key" | "kind" | "released" | "slug">;

export interface VersionRecords {
	gameVersion: string;
	records: readonly ChangeSource[];
}

const releasedOnly = (
	records: readonly ChangeSource[]
): Map<string, ChangeSource> =>
	new Map(
		records
			.filter((record) => record.released)
			.map((record) => [lineageId(record), record])
	);

/** The released ids (kind and key) that public views check references against. */
const releasedIds = (records: Map<string, ChangeSource>): ReleasedIds =>
	new Set(
		[...records.values()].map((record) => refId(record.kind, record.key))
	);

const TYPE_ORDER: Record<ChangeType, number> = {
	added: 0,
	changed: 1,
	removed: 2,
};

/** One fixed order, so the same inputs always give the same list. */
const byKindAndKey = (a: GameChangeRecord, b: GameChangeRecord): number =>
	TYPE_ORDER[a.type] - TYPE_ORDER[b.type] ||
	a.kind.localeCompare(b.kind) ||
	a.key.localeCompare(b.key);

/**
 * The change records of `current` against `previous`, the version just below
 * it. Only released records count, compared as the API shows them in their
 * own version, so a change never names a record that was hidden at the time.
 * Records are matched by lineage, so a scene that moved to another scene kind
 * (a rift that became a dojo) is one change under its new kind, not a
 * removal and an addition.
 */
export function computeChanges(
	current: VersionRecords,
	previous: VersionRecords
): GameChangeRecord[] {
	const now = releasedOnly(current.records);
	const before = releasedOnly(previous.records);
	const nowIds = releasedIds(now);
	const beforeIds = releasedIds(before);
	const base = (record: ChangeSource, type: ChangeType) => ({
		gameVersion: current.gameVersion,
		key: record.key,
		kind: record.kind,
		name: record.name,
		previousVersion: previous.gameVersion,
		slug: record.slug,
		type,
		...(record.variant ? { variant: record.variant } : {}),
	});
	const out: GameChangeRecord[] = [];
	for (const [id, record] of now) {
		const old = before.get(id);
		if (!old) {
			out.push({ ...base(record, "added"), fields: [], moreFields: 0 });
			continue;
		}
		const fields = diffPublicViews(
			publicView(old, beforeIds),
			publicView(record, nowIds)
		);
		if (fields.length > 0 || old.kind !== record.kind) {
			out.push({
				...base(record, "changed"),
				fields: fields.slice(0, MAX_FIELDS_PER_CHANGE),
				moreFields: Math.max(0, fields.length - MAX_FIELDS_PER_CHANGE),
			});
		}
	}
	for (const [id, record] of before) {
		if (!now.has(id)) {
			out.push({ ...base(record, "removed"), fields: [], moreFields: 0 });
		}
	}
	return out.sort(byKindAndKey);
}
