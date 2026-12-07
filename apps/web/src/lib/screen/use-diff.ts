"use client";

import type { VersionDiff } from "@mocodb/game-data/api";

import { type ApiStatus, useApiValue } from "./use-api";

/**
 * What changed in one game version, in the browser, for the versions panel
 * (GET /api/diff/:version). A diff the page was opened with is handed in as
 * `seed`; any other is fetched once and kept for the visit.
 */

export type DiffStatus = ApiStatus;

export interface DiffResult {
	diff?: VersionDiff;
	status: DiffStatus;
}

const kept = new Map<string, VersionDiff>();
const pathOf = (version: string): string =>
	`/api/diff/${encodeURIComponent(version)}`;
const readDiff = (body: unknown): VersionDiff =>
	(body as { diff: VersionDiff }).diff;

export function useDiff(
	version: string | undefined,
	seed?: VersionDiff
): DiffResult {
	if (seed) {
		kept.set(pathOf(seed.gameVersion), seed);
	}
	const { status, value } = useApiValue(
		kept,
		version ? pathOf(version) : undefined,
		readDiff
	);
	return { diff: value, status };
}
