import { hasPatchHistory } from "@mocodb/game-data/site";

import type { getVersions } from "@/lib/game-api";

type Versions = Awaited<ReturnType<typeof getVersions>>;

/**
 * True when the game versions panel has nothing to show: the versions answer
 * arrived and holds fewer than two versions, so its addresses open the browse
 * index instead. With the API down it is false, so the screen shows its own
 * offline state instead of a false redirect.
 */
export function patchesClosed(versions: Versions): boolean {
	return Boolean(versions && !hasPatchHistory(versions.versions));
}
