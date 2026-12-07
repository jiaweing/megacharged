"use client";

import type { EntityDetail } from "@mocodb/game-data/api";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { useEffect, useState } from "react";

import { apiBase } from "@/lib/asset";

/**
 * One record from the game API, in the browser, for the record panel
 * (GET /api/entities/:kind/:slug). A record the page was opened with is
 * handed in as `seed` and shows at once; any other is fetched once and kept
 * for the visit, so going back to it is instant.
 */

export type EntityStatus = "loading" | "ready" | "missing" | "error";

export interface EntityResult {
	entity?: EntityDetail;
	status: EntityStatus;
}

const kept = new Map<string, EntityDetail>();
const idOf = (kind: EntityKind, slug: string): string => `${kind}:${slug}`;

export function useEntity(
	ref: { kind: EntityKind; slug: string } | undefined,
	seed?: EntityDetail
): EntityResult {
	const id = ref ? idOf(ref.kind, ref.slug) : undefined;
	if (seed) {
		kept.set(idOf(seed.kind, seed.slug), seed);
	}
	const [loaded, setLoaded] = useState<
		{ id: string; result: EntityResult } | undefined
	>(undefined);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the id names the record
	useEffect(() => {
		if (!(ref && id) || kept.has(id)) {
			return;
		}
		const controller = new AbortController();
		const load = async () => {
			try {
				const response = await fetch(
					`${apiBase()}/api/entities/${ref.kind}/${encodeURIComponent(ref.slug)}`,
					{ signal: controller.signal }
				);
				if (response.status === 404) {
					setLoaded({ id, result: { status: "missing" } });
					return;
				}
				if (!response.ok) {
					throw new Error(`the API answered ${response.status}`);
				}
				const body = (await response.json()) as { entity: EntityDetail };
				kept.set(id, body.entity);
				setLoaded({ id, result: { entity: body.entity, status: "ready" } });
			} catch {
				if (!controller.signal.aborted) {
					setLoaded({ id, result: { status: "error" } });
				}
			}
		};
		load();
		return () => controller.abort();
	}, [id]);

	if (!id) {
		return { status: "loading" };
	}
	const known = kept.get(id);
	if (known) {
		return { entity: known, status: "ready" };
	}
	return loaded?.id === id ? loaded.result : { status: "loading" };
}
