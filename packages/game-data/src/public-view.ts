import type { EntityRef, GameEntity } from "./entity";
import { isEntityKind } from "./kinds";

/**
 * What the API shows of a record, and nothing more. The query layer and the
 * importer's change computation share these helpers, so a change can only ever
 * be about what a reader of the site could see in that version.
 */

/** "kind:key", the id of a record across versions. */
export const refId = (kind: string, key: string): string => `${kind}:${key}`;

/** Ids ("kind:key") of the records released in one version. */
export interface ReleasedIds {
	has: (id: string) => boolean;
}

/** The value as an entity reference, when it is one. */
export const asRef = (value: unknown): EntityRef | undefined => {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return;
	}
	const { kind, key } = value as Record<string, unknown>;
	if (
		typeof kind === "string" &&
		isEntityKind(kind) &&
		typeof key === "string"
	) {
		return { key, kind };
	}
};

/** Keys whose reference makes the whole containing object about that entity. */
const OWNER_KEYS = ["ref", "area", "from", "to"] as const;

/** Removes every reference to an unreleased entity, and objects that are about one. */
export function stripUnreleased(
	value: unknown,
	released: ReleasedIds
): unknown {
	const releasedRef = (ref: EntityRef): boolean =>
		released.has(refId(ref.kind, ref.key));
	const aboutUnreleased = (item: unknown): boolean => {
		const self = asRef(item);
		if (self) {
			return !releasedRef(self);
		}
		if (typeof item !== "object" || item === null) {
			return false;
		}
		return OWNER_KEYS.some((key) => {
			const ref = asRef((item as Record<string, unknown>)[key]);
			return ref !== undefined && !releasedRef(ref);
		});
	};
	if (Array.isArray(value)) {
		return value
			.filter((item) => !aboutUnreleased(item))
			.map((item) => stripUnreleased(item, released));
	}
	if (typeof value === "object" && value !== null) {
		const out: Record<string, unknown> = {};
		for (const [key, inner] of Object.entries(value)) {
			const ref = asRef(inner);
			if (ref && !releasedRef(ref)) {
				continue;
			}
			out[key] = stripUnreleased(inner, released);
		}
		return out;
	}
	return value;
}

/** Calls `visit` for every entity reference inside a value, at any depth. */
export function collectRefs(
	value: unknown,
	visit: (ref: EntityRef) => void
): void {
	const ref = asRef(value);
	if (ref) {
		visit(ref);
		return;
	}
	if (Array.isArray(value)) {
		for (const item of value) {
			collectRefs(item, visit);
		}
	} else if (typeof value === "object" && value !== null) {
		for (const inner of Object.values(value)) {
			collectRefs(inner, visit);
		}
	}
}

/** The fields of a record a reader can see; the version history compares these. */
export type PublicSource = Pick<
	GameEntity,
	"data" | "description" | "name" | "refs" | "stats" | "variant"
>;

export interface PublicView {
	data: unknown;
	description?: string;
	name: string;
	refs: EntityRef[];
	stats: GameEntity["stats"];
	variant?: string;
}

/**
 * A record as the API shows it in a version whose released records are
 * `released`: references to hidden records are gone. Art, search text, the
 * content hash, first and last seen and ids are not part of it.
 */
export function publicView(
	record: PublicSource,
	released: ReleasedIds
): PublicView {
	return {
		data: stripUnreleased(record.data, released),
		description: record.description || undefined,
		name: record.name,
		refs: record.refs.filter((ref) => released.has(refId(ref.kind, ref.key))),
		stats: record.stats,
		variant: record.variant || undefined,
	};
}
