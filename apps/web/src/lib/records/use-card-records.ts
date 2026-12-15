"use client";

import type { EntitySummary } from "@mocodb/game-data/api";
import { CARD_ART_KINDS } from "@mocodb/game-data/card-art";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { useEffect, useState } from "react";

import { withSession } from "@/lib/session-id";

import { recordsUrl } from "./use-records";

/**
 * The list items of the questlines, story quests and campaigns a list names
 * (GET /api/entities/:kind), by "kind:slug", for their card art
 * (`cardArt`) where only a reference to them is at hand, such as the quest
 * zones of an area. Each kind is asked once per page.
 */

const asked = new Map<EntityKind, Promise<EntitySummary[]>>();

const listOf = (kind: EntityKind): Promise<EntitySummary[]> => {
	let pending = asked.get(kind);
	if (!pending) {
		pending = fetch(recordsUrl(kind), withSession())
			.then((response) =>
				response.ok
					? (response.json() as Promise<{ items: EntitySummary[] }>)
					: { items: [] }
			)
			.then((body) => body.items)
			.catch(() => {
				asked.delete(kind);
				return [];
			});
		asked.set(kind, pending);
	}
	return pending;
};

export function useCardRecords(
	entries: readonly ({ kind: EntityKind; slug: string } | undefined)[]
): Map<string, EntitySummary> {
	const kinds = [
		...new Set(
			entries.flatMap((entry) =>
				entry && CARD_ART_KINDS.has(entry.kind) ? [entry.kind] : []
			)
		),
	]
		.sort()
		.join(",");
	const [records, setRecords] = useState<Map<string, EntitySummary>>(
		() => new Map()
	);
	useEffect(() => {
		if (!kinds) {
			return;
		}
		let live = true;
		Promise.all(
			kinds.split(",").map((kind) => listOf(kind as EntityKind))
		).then((lists) => {
			if (live) {
				setRecords(
					new Map(
						lists.flat().map((item) => [`${item.kind}:${item.slug}`, item])
					)
				);
			}
		});
		return () => {
			live = false;
		};
	}, [kinds]);
	return records;
}
