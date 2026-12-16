import { type EntityKind, lineageId } from "@mocodb/game-data/kinds";
import type { KindCounts } from "@mocodb/game-data/records";

import { canonical, type DraftEntity, refKey } from "./entity-factory";

/**
 * The per-run log of data imports: what one import put on the site, changed,
 * hid and took off it, as counts per kind and record keys. It names game
 * records only, never a person, a host or a database address.
 */

/** Tools that write an import run. */
export type ImportTool = "import.ts" | "update.ts";

/** Record keys kept per list in the database; the rest is only counted. */
export const KEPT_KEYS = 500;
/** Record keys per list on the JSON log line, which must stay one readable line. */
export const LINE_KEYS = 25;
const MAX_ERROR = 500;
const DATABASE_LOGIN = /(mongodb(?:\+srv)?:\/\/)[^@/\s]*@/g;

/** One list of the log: all counted, the first keys named. */
export interface LoggedRecords {
	counts: KindCounts;
	/** "kind:key" in order, at most KEPT_KEYS. */
	keys: string[];
	total: number;
}

export interface ImportChanges {
	/** Shown now and not before (new in the data, or hidden until now). */
	added: LoggedRecords;
	/** Shown before and now, same content, with other pictures or another model. */
	artChanged: LoggedRecords;
	/** Shown before and now, with other content. */
	changed: LoggedRecords;
	/** Shown before, still in the data, hidden now. */
	hidden: LoggedRecords;
	/** New in the data and kept hidden. */
	newHidden: LoggedRecords;
	/** Shown before, not in the data any more. */
	removed: LoggedRecords;
}

export const CHANGE_LISTS = [
	"added",
	"changed",
	"artChanged",
	"hidden",
	"removed",
	"newHidden",
] as const satisfies readonly (keyof ImportChanges)[];

/** One import run (collection import_runs). */
export interface ImportRunRecord {
	/** Next build id of the image the import ran in, as in the API's log lines. */
	build?: string;
	/** Left out when the run failed before its records were built. */
	changes?: ImportChanges;
	/** Code commit, when MOCODB_COMMIT names it. */
	commit?: string;
	/**
	 * Version the lists compare with: the same one for a re-import, else the
	 * one just below it. Missing for the first version.
	 */
	comparedWith?: string;
	contentVersion?: string;
	endedAt: Date;
	error?: string;
	gameVersion: string;
	releasedCounts?: KindCounts;
	/** A failed run's lists say what it was about to do. */
	result: "failed" | "imported";
	startedAt: Date;
	tool: ImportTool;
}

/** What the log reads of each record stored before the import. */
export interface RecordBefore {
	art?: unknown;
	contentHash: string;
	key: string;
	kind: EntityKind;
	released: boolean;
}

function list(records: { key: string; kind: EntityKind }[]): LoggedRecords {
	const counts: KindCounts = {};
	for (const { kind } of records) {
		counts[kind] = (counts[kind] ?? 0) + 1;
	}
	return {
		counts,
		keys: records.map(refKey).sort().slice(0, KEPT_KEYS),
		total: records.length,
	};
}

const sameArt = (a: unknown, b: unknown): boolean =>
	JSON.stringify(canonical(a ?? null)) === JSON.stringify(canonical(b ?? null));

/** Sorts the records of a build and of the version before into the log's lists. */
export function compareRecords(
	before: readonly RecordBefore[],
	entities: readonly DraftEntity[]
): ImportChanges {
	const old = new Map(before.map((record) => [lineageId(record), record]));
	const lists: Record<keyof ImportChanges, RecordBefore[]> = {
		added: [],
		artChanged: [],
		changed: [],
		hidden: [],
		newHidden: [],
		removed: [],
	};
	const present = new Set<string>();
	for (const entity of entities) {
		const id = lineageId(entity);
		present.add(id);
		const was = old.get(id);
		if (!entity.released) {
			if (was?.released) {
				lists.hidden.push(entity);
			} else if (!was) {
				lists.newHidden.push(entity);
			}
		} else if (!was?.released) {
			lists.added.push(entity);
		} else if (was.contentHash !== entity.contentHash) {
			lists.changed.push(entity);
		} else if (!sameArt(was.art, entity.art)) {
			lists.artChanged.push(entity);
		}
	}
	lists.removed = before.filter(
		(record) => record.released && !present.has(lineageId(record))
	);
	return {
		added: list(lists.added),
		artChanged: list(lists.artChanged),
		changed: list(lists.changed),
		hidden: list(lists.hidden),
		newHidden: list(lists.newHidden),
		removed: list(lists.removed),
	};
}

/** An error's first line, without a database login and cut to a sane length. */
export const logError = (error: unknown): string =>
	(
		(error instanceof Error ? error.message : String(error)).split("\n")[0] ??
		""
	)
		.replace(DATABASE_LOGIN, "$1***@")
		.slice(0, MAX_ERROR);

/** The run as one JSON log line, in the shape of the API's lines (`kind`, `ts`). */
export function logLine(run: ImportRunRecord): string {
	const { changes, endedAt, startedAt, ...fields } = run;
	return JSON.stringify({
		kind: "data-import",
		ts: endedAt.toISOString(),
		...fields,
		startedAt: startedAt.toISOString(),
		...(changes && {
			changes: Object.fromEntries(
				CHANGE_LISTS.map((name) => [
					name,
					{ ...changes[name], keys: changes[name].keys.slice(0, LINE_KEYS) },
				])
			),
		}),
	});
}

const perKind = (counts: KindCounts): string =>
	Object.entries(counts)
		.map(([kind, count]) => `${kind} ${count}`)
		.join(", ");

/** The run as text for a person: one head line, one line per list that has records. */
export function describeRun(run: ImportRunRecord, keys = LINE_KEYS): string {
	const seconds = Math.round(
		(run.endedAt.getTime() - run.startedAt.getTime()) / 1000
	);
	const code = run.commit ?? (run.build && `build ${run.build}`);
	const lines = [
		[
			run.startedAt.toISOString(),
			`${run.gameVersion} ${run.result}`,
			`${seconds} s`,
			run.tool,
			code ?? "code unknown",
			run.comparedWith ? `against ${run.comparedWith}` : "nothing to compare",
		].join(" | "),
	];
	if (run.error) {
		lines.push(`  error: ${run.error}`);
	}
	for (const name of run.changes ? CHANGE_LISTS : []) {
		const records = run.changes?.[name];
		if (!records?.total) {
			continue;
		}
		const named = records.keys.slice(0, keys);
		const more = records.total - named.length;
		lines.push(
			`  ${name} ${records.total} (${perKind(records.counts)}): ${named.join(", ")}${more > 0 ? `, and ${more} more` : ""}`
		);
	}
	return lines.join("\n");
}
