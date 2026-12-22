"use client";

import type { EntitySummary } from "@mocodb/game-data/api";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { useCallback, useEffect, useState } from "react";

import { apiBase } from "@/lib/asset";
import { withSession } from "@/lib/session-id";

/**
 * The released records of one kind from the game API, in the browser, for
 * any panel or list (GET /api/entities/:kind; each item carries its still
 * and model URL when it has a 3D model). Not tied to a page: the record
 * components take the records as props, this hook is one way to get them.
 */

export type RecordsStatus = "loading" | "ready" | "error";

export interface RecordsResult {
	records: EntitySummary[];
	/** Asks the API again, for example after an error. */
	reload: () => void;
	status: RecordsStatus;
}

export const recordsUrl = (kind: EntityKind, gameVersion?: string): string =>
	`${apiBase()}/api/entities/${kind}${
		gameVersion ? `?version=${encodeURIComponent(gameVersion)}` : ""
	}`;

export function useRecords(
	kind: EntityKind,
	gameVersion?: string,
	/** False: asks nothing yet, and says it is loading. */
	wanted = true
): RecordsResult {
	const [records, setRecords] = useState<EntitySummary[]>([]);
	const [status, setStatus] = useState<RecordsStatus>("loading");
	const [attempt, setAttempt] = useState(0);
	const reload = useCallback(() => setAttempt((n) => n + 1), []);

	useEffect(() => {
		if (!wanted) {
			return;
		}
		const controller = new AbortController();
		setStatus("loading");
		const load = async () => {
			try {
				const response = await fetch(
					recordsUrl(kind, gameVersion),
					withSession({
						// A reload asks the API again instead of the HTTP cache.
						cache: attempt > 0 ? "reload" : "default",
						signal: controller.signal,
					})
				);
				if (!response.ok) {
					throw new Error(`the API answered ${response.status}`);
				}
				const body = (await response.json()) as { items: EntitySummary[] };
				setRecords(body.items);
				setStatus("ready");
			} catch {
				if (!controller.signal.aborted) {
					setStatus("error");
				}
			}
		};
		load();
		return () => controller.abort();
	}, [kind, gameVersion, attempt, wanted]);

	return { records, reload, status };
}
