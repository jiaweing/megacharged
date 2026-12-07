import { hasPatchHistory } from "@mocodb/game-data/site";
import { notFound } from "next/navigation";

import { getVersions } from "@/lib/game-api";

type Versions = Awaited<ReturnType<typeof getVersions>>;

/**
 * True when the patch pages must not exist: the versions answer arrived and
 * holds fewer than two versions. With the API down it is false, so the pages
 * show their Offline view instead of a false 404.
 */
export function patchesClosed(versions: Versions): boolean {
	return Boolean(versions && !hasPatchHistory(versions.versions));
}

/**
 * The versions answer, or a 404 while there is nothing to compare. Called from
 * a page and from its generateMetadata, so the tab title of the 404 is the
 * not-found title and not the patch page's own. getVersions is cached per
 * render, so both calls cost one request.
 */
export async function requirePatchHistory(): Promise<Versions> {
	const versions = await getVersions();
	if (patchesClosed(versions)) {
		notFound();
	}
	return versions;
}
