"use client";

import type { VersionDiff } from "@mocodb/game-data/api";
import { diffApiPath } from "@mocodb/game-data/compact";

import { type PatchView, patchView } from "@/lib/game/patch-view";

import { type ApiStatus, seedStore, useApiValue } from "./use-api";

/**
 * What changed in one game version, in the browser, for the versions panel
 * (GET /api/diff/:version). A diff the page was opened with is handed in as
 * `seed`; any other is fetched once and kept for the visit.
 */

export type DiffStatus = ApiStatus;

export interface DiffResult {
	diff?: PatchView;
	status: DiffStatus;
}

const kept = new Map<string, PatchView>();
const pathOf = (version: string): string => `/api${diffApiPath(version)}`;
const readDiff = (body: unknown): PatchView =>
	patchView((body as { diff: VersionDiff }).diff);

export function useDiff(
	version: string | undefined,
	seed?: PatchView
): DiffResult {
	const path = version ? pathOf(version) : undefined;
	const seedPath = seed ? pathOf(seed.gameVersion) : undefined;
	if (seed && seedPath) {
		seedStore(kept, seedPath, seed);
	}
	const { status, value } = useApiValue(kept, path, readDiff);
	if (seed && seedPath === path) {
		return { diff: seed, status: "ready" };
	}
	return { diff: value, status };
}
