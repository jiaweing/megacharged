"use client";

import type { EntityDetail } from "@mocodb/game-data/api";
import {
	type CompactEntity,
	expandEntity,
	recordApiPath,
} from "@mocodb/game-data/compact";
import type { EntityKind } from "@mocodb/game-data/kinds";

import {
	type ApiStatus,
	prefetchApiValue,
	seedStore,
	useApiValue,
} from "./use-api";

/**
 * One record from the game API, in the browser, for the record panel
 * (GET /api/entities/:kind/:slug). A record the page was opened with is
 * handed in as `seed` and shows at once; any other is fetched once and kept
 * for the visit, so going back to it is instant.
 */

export type EntityStatus = ApiStatus;

export interface EntityResult {
	entity?: EntityDetail;
	status: EntityStatus;
}

const kept = new Map<string, EntityDetail>();
const pathOf = (kind: EntityKind, slug: string): string =>
	`/api${recordApiPath(kind, slug)}`;
const readEntity = (body: unknown): EntityDetail =>
	expandEntity((body as { entity: CompactEntity }).entity);

/** Starts fetching a record the reader is about to open (see prefetchApiValue). */
export const prefetchEntity = (ref: { kind: EntityKind; slug: string }) =>
	prefetchApiValue(kept, pathOf(ref.kind, ref.slug), readEntity);

export function useEntity(
	ref: { kind: EntityKind; slug: string } | undefined,
	seed?: EntityDetail
): EntityResult {
	const path = ref ? pathOf(ref.kind, ref.slug) : undefined;
	const seedPath = seed ? pathOf(seed.kind, seed.slug) : undefined;
	if (seed && seedPath) {
		seedStore(kept, seedPath, seed);
	}
	const { status, value } = useApiValue(kept, path, readEntity);
	if (seed && seedPath === path) {
		return { entity: seed, status: "ready" };
	}
	return { entity: value, status };
}
