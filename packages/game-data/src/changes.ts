import type { CreatureData, GameEntity } from "./entity";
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
const releasedIds = (records: Map<string, ChangeSource>): Set<string> =>
	new Set(
		[...records.values()].map((record) => refId(record.kind, record.key))
	);

/** Kinds a version has any record of, released or not: the kinds it was read for. */
const readKinds = (records: readonly ChangeSource[]): Set<string> =>
	new Set(records.map((record) => record.kind));

/** The ids of `ids` whose kind is in `kinds`: the refs both sides can compare. */
const ofKinds = (ids: Set<string>, kinds: Set<string>): ReleasedIds =>
	new Set([...ids].filter((id) => kinds.has(id.slice(0, id.indexOf(":")))));

/** A list that appeared or went empty only because its refs were all dropped. */
const emptyListOnly = (field: { after?: unknown; before?: unknown }) =>
	(field.before === undefined &&
		Array.isArray(field.after) &&
		field.after.length === 0) ||
	(field.after === undefined &&
		Array.isArray(field.before) &&
		field.before.length === 0);

/** Texts the importer learned to read later, by their path in a field change. */
const LATER_TEXTS: Record<string, (record: ChangeSource) => unknown> = {
	"data.scientificName": ({ data }) =>
		(data as Partial<CreatureData>).scientificName,
	description: ({ description }) => description,
};

/** `kind:path` of the later texts that any record of a version has. */
const readTexts = (records: readonly ChangeSource[]): Set<string> =>
	new Set(
		records.flatMap((record) =>
			Object.entries(LATER_TEXTS)
				.filter(([, read]) => read(record))
				.map(([path]) => `${record.kind}:${path}`)
		)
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
 * removal and an addition. With `bothReadOnly`, a kind one side has no record
 * of at all (an older build whose files for it were not read) is not compared:
 * its records are neither added nor removed, since nothing says what that
 * version had, and refs to them (a weapon's new list of skins) are not
 * compared either. A description or species name that no record of a kind has
 * on one side was not read there, so it is no change. The importer sets it; a
 * matched record is still compared.
 */
export function computeChanges(
	current: VersionRecords,
	previous: VersionRecords,
	{ bothReadOnly = false }: { bothReadOnly?: boolean } = {}
): GameChangeRecord[] {
	const now = releasedOnly(current.records);
	const before = releasedOnly(previous.records);
	const kindsNow = readKinds(current.records);
	const kindsBefore = readKinds(previous.records);
	const nowIds = bothReadOnly
		? ofKinds(releasedIds(now), kindsBefore)
		: releasedIds(now);
	const beforeIds = bothReadOnly
		? ofKinds(releasedIds(before), kindsNow)
		: releasedIds(before);
	const textsNow = readTexts(current.records);
	const textsBefore = readTexts(previous.records);
	const unread = (old: ChangeSource, record: ChangeSource, path: string) =>
		path in LATER_TEXTS &&
		!(
			textsBefore.has(`${old.kind}:${path}`) &&
			textsNow.has(`${record.kind}:${path}`)
		);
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
			if (bothReadOnly && !kindsBefore.has(record.kind)) {
				continue;
			}
			out.push({ ...base(record, "added"), fields: [], moreFields: 0 });
			continue;
		}
		const fields = diffPublicViews(
			publicView(old, beforeIds),
			publicView(record, nowIds)
		).filter(
			(field) =>
				!(
					bothReadOnly &&
					(emptyListOnly(field) || unread(old, record, field.path))
				)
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
		if (!now.has(id) && (kindsNow.has(record.kind) || !bothReadOnly)) {
			out.push({ ...base(record, "removed"), fields: [], moreFields: 0 });
		}
	}
	return out.sort(byKindAndKey);
}
