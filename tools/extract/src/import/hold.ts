import { type EntityKind, lineageId } from "@mocodb/game-data/kinds";
import { isAllowlisted } from "@mocodb/game-data/release";

import type { DraftEntity } from "./entity-factory";

/** Release rule of a record that hold mode keeps hidden. */
export const HOLD_RULE =
	"hidden: new record held (MOCODB_UPDATE_NEW_RECORDS=hold)";

type Allowlisted = (kind: EntityKind, key: string) => boolean;

/** Hides every released record the rule picks, unless the allowlist releases it. */
function hold(
	entities: DraftEntity[],
	picks: (id: string) => boolean,
	allowlisted: Allowlisted
): number {
	let held = 0;
	for (const entity of entities) {
		if (
			entity.released &&
			picks(lineageId(entity)) &&
			!allowlisted(entity.kind, entity.key)
		) {
			entity.released = false;
			entity.releaseRule = HOLD_RULE;
			held += 1;
		}
	}
	return held;
}

/**
 * Hold mode of the update job: a released record whose lineage id (kind and
 * key; a scene moved between area, rift and dojo keeps its id) is not shown
 * in the live version stays hidden unless the allowlist releases it. A record
 * the live version has but hides counts as new too. Only ever hides; the
 * release gate itself is unchanged. Returns how many records it held.
 */
export const holdNewRecords = (
	entities: DraftEntity[],
	shownKeys: ReadonlySet<string>,
	allowlisted: Allowlisted = isAllowlisted
): number => hold(entities, (id) => !shownKeys.has(id), allowlisted);

/**
 * Every import, in hold mode or not: a record the live version holds back
 * stays held until the allowlist releases it, so a later import (a re-run, or
 * import.ts) never publishes it by accident. Returns how many it kept.
 */
export const keepHeldRecords = (
	entities: DraftEntity[],
	heldKeys: ReadonlySet<string>,
	allowlisted: Allowlisted = isAllowlisted
): number => hold(entities, (id) => heldKeys.has(id), allowlisted);
