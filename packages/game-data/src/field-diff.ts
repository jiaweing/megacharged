import { asRef, type PublicView, refId } from "./public-view";
import { isTarget, targetIdentity } from "./targets";

/**
 * The field changes between two public views of one record. Pure: no
 * database, no clock. Paths are stable and readable:
 *
 * - `name`, `description`, `variant`, `data.map.width`: object keys joined by dots.
 * - `stats.Damage`, `data.levels[2].Heal per hit`: a list of stats is matched by
 *   label, and the path names the label; the value is the stat's value.
 * - `refs[monster:drog]`, `data.drops[weapon:old_sword].chance`: list items
 *   that are a reference, or carry an identity (`id`, `key`, `ref`, `area` with
 *   its `zone`, or `character`), are matched by it, so a reorder alone is not a
 *   change. Two items with the same identity get `#2`, `#3` in list order.
 * - A score or time goal is matched by its measure and goal number, as in
 *   `data.targets[score:3].value`.
 * - `data.steps[0].text`: any other list is matched by index.
 *
 * A value that exists on one side only, or whose type differs, is one change
 * with the whole value. Values are kept as they are (numbers stay numbers).
 */

export interface FieldChange {
	/** Absent when the field did not exist in the version before. */
	after?: unknown;
	/** Absent when the field does not exist any more. */
	before?: unknown;
	path: string;
}

/** The public fields in the order a reader meets them on a page. */
const PUBLIC_FIELDS = [
	"name",
	"variant",
	"description",
	"stats",
	"data",
	"refs",
] as const satisfies readonly (keyof PublicView)[];

type Plain = Record<string, unknown>;

const isPlain = (value: unknown): value is Plain =>
	typeof value === "object" && value !== null && !Array.isArray(value);

interface StatLike {
	label: string;
	value: unknown;
}

const isStat = (value: unknown): value is StatLike =>
	isPlain(value) && typeof value.label === "string" && "value" in value;

/** The identity of a list item, or undefined when it has none. */
function identityOf(item: unknown): string | undefined {
	const self = asRef(item);
	if (self) {
		return refId(self.kind, self.key);
	}
	if (!isPlain(item)) {
		return;
	}
	if (isStat(item)) {
		return item.label;
	}
	for (const field of ["id", "key"] as const) {
		const value = item[field];
		if (typeof value === "string") {
			return value;
		}
	}
	const ref = asRef(item.ref);
	if (ref) {
		return refId(ref.kind, ref.key);
	}
	const area = asRef(item.area);
	if (area) {
		const zone = typeof item.zone === "string" ? `/${item.zone}` : "";
		return `${refId(area.kind, area.key)}${zone}`;
	}
	if (isTarget(item)) {
		return targetIdentity(item);
	}
	return typeof item.character === "string" ? item.character : undefined;
}

interface Keyed {
	item: unknown;
	segment: string;
}

/** Path segments of each item, or undefined when the list is matched by index. */
function keyItems(
	path: string,
	items: readonly unknown[]
): Keyed[] | undefined {
	const ids = items.map(identityOf);
	if (ids.some((id) => id === undefined)) {
		return;
	}
	const seen = new Map<string, number>();
	return items.map((item, index) => {
		const id = ids[index] as string;
		const count = (seen.get(id) ?? 0) + 1;
		seen.set(id, count);
		const name = count > 1 ? `${id}#${count}` : id;
		return {
			item,
			segment: isStat(item) ? `${path}.${name}` : `${path}[${name}]`,
		};
	});
}

/** The value a path stands for: a stat's value, anything else as it is. */
const shownValue = (item: unknown): unknown =>
	isStat(item) ? item.value : item;

function diffLists(
	path: string,
	before: readonly unknown[],
	after: readonly unknown[],
	out: FieldChange[]
): void {
	const keyedBefore = keyItems(path, before);
	const keyedAfter = keyItems(path, after);
	if (!(keyedBefore && keyedAfter)) {
		const length = Math.max(before.length, after.length);
		for (let index = 0; index < length; index += 1) {
			diffValue(
				`${path}[${index}]`,
				index < before.length ? before[index] : undefined,
				index < after.length ? after[index] : undefined,
				out
			);
		}
		return;
	}
	const previous = new Map(keyedBefore.map((k) => [k.segment, k.item]));
	const current = new Set(keyedAfter.map((k) => k.segment));
	for (const { segment, item } of keyedAfter) {
		diffValue(
			segment,
			shownValue(previous.get(segment)),
			shownValue(item),
			out
		);
	}
	for (const { segment, item } of keyedBefore) {
		if (!current.has(segment)) {
			diffValue(segment, shownValue(item), undefined, out);
		}
	}
}

const join = (path: string, key: string): string =>
	path === "" ? key : `${path}.${key}`;

function diffValue(
	path: string,
	before: unknown,
	after: unknown,
	out: FieldChange[]
): void {
	if (before === undefined && after === undefined) {
		return;
	}
	if (before === undefined) {
		out.push({ after, path });
		return;
	}
	if (after === undefined) {
		out.push({ before, path });
		return;
	}
	if (Array.isArray(before) && Array.isArray(after)) {
		diffLists(path, before, after, out);
		return;
	}
	if (isPlain(before) && isPlain(after)) {
		const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
		for (const key of keys.sort()) {
			diffValue(join(path, key), before[key], after[key], out);
		}
		return;
	}
	if (!Object.is(before, after)) {
		out.push({ after, before, path });
	}
}

/** Every field change between two values, under a starting path. */
export function diffFields(
	before: unknown,
	after: unknown,
	path = ""
): FieldChange[] {
	const out: FieldChange[] = [];
	diffValue(path, before, after, out);
	return out;
}

/** Every field change between two public views of a record, in page order. */
export function diffPublicViews(
	before: PublicView,
	after: PublicView
): FieldChange[] {
	const out: FieldChange[] = [];
	for (const field of PUBLIC_FIELDS) {
		diffValue(field, before[field], after[field], out);
	}
	return out;
}

/** One step of a path: an object key (or stat label), or a list item. */
export type PathSegment =
	| { kind: "field"; name: string }
	| { kind: "item"; id: string };

const SEGMENT = /([^.[\]]+)|\[([^\]]*)\]/g;

/** Splits a path written by this module into its steps. */
export function pathSegments(path: string): PathSegment[] {
	return [...path.matchAll(SEGMENT)].map((match) =>
		match[1] === undefined
			? { id: match[2] ?? "", kind: "item" }
			: { kind: "field", name: match[1] }
	);
}
