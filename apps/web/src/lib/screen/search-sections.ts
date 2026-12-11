import type { SearchResult } from "@mocodb/game-data/api";

import { groupOfKind, KIND_GROUPS, type KindGroup } from "./panel-path";

export interface SearchSection {
	group: KindGroup;
	results: SearchResult[];
}

/** A result from an API without match scores ranks level with all others. */
const scoreOf = (result: SearchResult): number =>
	result.match ?? Number.POSITIVE_INFINITY;

/**
 * Search results in the browse index's groups, at most `perGroup` each and
 * in the order the API ranked them. The group with the best match comes
 * first, so a weak match in one group never sits above a better one in
 * another; groups that match equally well keep the index's order.
 */
export function searchSections(
	results: readonly SearchResult[],
	perGroup: number
): SearchSection[] {
	return KIND_GROUPS.map((group, order) => {
		const inGroup = results
			.filter((result) => groupOfKind(result.kind).id === group.id)
			.slice(0, perGroup);
		return {
			best: Math.min(...inGroup.map(scoreOf)),
			order,
			section: { group, results: inGroup },
		};
	})
		.filter(({ section }) => section.results.length > 0)
		.sort((a, b) => (a.best === b.best ? a.order - b.order : a.best - b.best))
		.map(({ section }) => section);
}
