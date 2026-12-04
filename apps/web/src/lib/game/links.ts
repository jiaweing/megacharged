import type { EntityDetail } from "@mocodb/game-data/api";
import type { EntityRef } from "@mocodb/game-data/entity";

import type { MarkerLink } from "@/components/game/map-view";

/** The "kind:key" id the API uses for references. */
export const refId = (ref: EntityRef): string => `${ref.kind}:${ref.key}`;

/**
 * Every released entity an entry points at, by "kind:key": the references the
 * API resolved plus the ones inside its data. Unreleased targets are never in
 * either, so a missing id means "do not link".
 */
export function entityLinks(
	entity: Pick<EntityDetail, "linked" | "refs">
): Record<string, MarkerLink> {
	const out: Record<string, MarkerLink> = {};
	for (const ref of [...Object.values(entity.linked), ...entity.refs]) {
		out[refId(ref)] = { kind: ref.kind, name: ref.name, slug: ref.slug };
	}
	return out;
}

/** Resolves refs to links, keeping order, dropping unreleased and repeated ones. */
export function resolveRefs(
	refs: readonly EntityRef[],
	links: Record<string, MarkerLink>
): MarkerLink[] {
	const seen = new Set<string>();
	const out: MarkerLink[] = [];
	for (const ref of refs) {
		const link = links[refId(ref)];
		const id = link ? `${link.kind}:${link.slug}` : undefined;
		if (link && id && !seen.has(id)) {
			seen.add(id);
			out.push(link);
		}
	}
	return out;
}
