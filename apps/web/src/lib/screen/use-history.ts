"use client";

import type { EntityHistory } from "@mocodb/game-data/api";
import type { EntityKind } from "@mocodb/game-data/kinds";

import { type ApiResult, useApiValue } from "./use-api";

/**
 * The version history of one record, in the browser, for the record panel
 * (GET /api/entities/:kind/:slug/history). The panel asks for it only once
 * there are two game versions to compare; fetched once and kept for the visit.
 */

const kept = new Map<string, EntityHistory>();
const readHistory = (body: unknown): EntityHistory =>
	(body as { history: EntityHistory }).history;

export function useHistory(ref: {
	kind: EntityKind;
	slug: string;
}): ApiResult<EntityHistory> {
	return useApiValue(
		kept,
		`/api/entities/${ref.kind}/${encodeURIComponent(ref.slug)}/history`,
		readHistory
	);
}
