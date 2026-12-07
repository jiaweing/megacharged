"use client";

import type { VersionDiff } from "@mocodb/game-data/api";
import { useEffect, useState } from "react";

import { apiBase } from "@/lib/asset";

/**
 * What changed in one game version, in the browser, for the versions panel
 * (GET /api/diff/:version). A diff the page was opened with is handed in as
 * `seed`; any other is fetched once and kept for the visit.
 */

export type DiffStatus = "loading" | "ready" | "missing" | "error";

export interface DiffResult {
	diff?: VersionDiff;
	status: DiffStatus;
}

const kept = new Map<string, VersionDiff>();

export function useDiff(
	version: string | undefined,
	seed?: VersionDiff
): DiffResult {
	if (seed) {
		kept.set(seed.gameVersion, seed);
	}
	const [loaded, setLoaded] = useState<
		{ result: DiffResult; version: string } | undefined
	>(undefined);

	useEffect(() => {
		if (!version || kept.has(version)) {
			return;
		}
		const controller = new AbortController();
		const load = async () => {
			try {
				const response = await fetch(
					`${apiBase()}/api/diff/${encodeURIComponent(version)}`,
					{ signal: controller.signal }
				);
				if (response.status === 404) {
					setLoaded({ result: { status: "missing" }, version });
					return;
				}
				if (!response.ok) {
					throw new Error(`the API answered ${response.status}`);
				}
				const body = (await response.json()) as { diff: VersionDiff };
				kept.set(version, body.diff);
				setLoaded({ result: { diff: body.diff, status: "ready" }, version });
			} catch {
				if (!controller.signal.aborted) {
					setLoaded({ result: { status: "error" }, version });
				}
			}
		};
		load();
		return () => controller.abort();
	}, [version]);

	if (!version) {
		return { status: "loading" };
	}
	const known = kept.get(version);
	if (known) {
		return { diff: known, status: "ready" };
	}
	return loaded?.version === version ? loaded.result : { status: "loading" };
}
