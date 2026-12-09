import { type EntityKind, lineageId } from "@mocodb/game-data/kinds";
import { isAllowlisted } from "@mocodb/game-data/release";

import type { DraftEntity } from "./entity-factory";

/** Release rule of a record that hold mode keeps hidden. */
export const HOLD_RULE =
	"hidden: new record held (MOCODB_UPDATE_NEW_RECORDS=hold)";

/**
 * Hold mode of the update job: a released record whose lineage id (kind and
 * key; a scene moved between area, rift and dojo keeps its id) is not in the
 * live version stays hidden unless the allowlist releases it. Only
 * ever hides; the release gate itself is unchanged. Returns how many records
 * it held.
 */
export function holdNewRecords(
	entities: DraftEntity[],
	liveKeys: Set<string>,
	allowlisted: (kind: EntityKind, key: string) => boolean = isAllowlisted
): number {
	let held = 0;
	for (const entity of entities) {
		if (
			entity.released &&
			!liveKeys.has(lineageId(entity)) &&
			!allowlisted(entity.kind, entity.key)
		) {
			entity.released = false;
			entity.releaseRule = HOLD_RULE;
			held += 1;
		}
	}
	return held;
}
