import type { RecordRef } from "@/lib/screen/panel-state";

/**
 * The list a record was opened from, so a phone can go on to the record
 * beside it without going back. Kept outside React: opening a record of
 * another map draws the whole screen anew.
 */

/** A record's neighbours in its list; undefined at an end of it. */
export interface Beside {
	next: RecordRef | undefined;
	previous: RecordRef | undefined;
}

let row: readonly RecordRef[] = [];

/** Keeps the records of a list in the order they are shown; none forgets it. */
export function holdRow(records: readonly RecordRef[]) {
	row = records;
}

/** The records before and after `ref` in the list kept last. */
export function besideRecord(ref: RecordRef | undefined): Beside {
	const at = ref
		? row.findIndex((item) => item.slug === ref.slug && item.kind === ref.kind)
		: -1;
	return at < 0
		? { next: undefined, previous: undefined }
		: { next: row[at + 1], previous: row[at - 1] };
}
