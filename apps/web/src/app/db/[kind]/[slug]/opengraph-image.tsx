import type { EntityDetail } from "@mocodb/game-data/api";
import {
	type CompactEntity,
	expandEntity,
	recordApiPath,
} from "@mocodb/game-data/compact";
import {
	type EntityKind,
	KIND_INFO,
	kindFromPath,
} from "@mocodb/game-data/kinds";
import { recordDescription } from "@mocodb/game-data/seo";
import { notFound } from "next/navigation";

import { serverUrl } from "@/lib/game-api";
import { clipNote, OG_SIZE, OG_TYPE, shareCard } from "@/lib/og-card";

/* The share card of one record: its kind, its name and the facts of its search description. */

export const alt =
	"A Megacharged card naming this mo.co record and its key facts";
export const size = OG_SIZE;
export const contentType = OG_TYPE;

/** A card is drawn once an hour at most; the game data changes with game updates. */
export const revalidate = 3600;

const TIMEOUT_MS = 8000;

async function record(
	kind: EntityKind,
	slug: string
): Promise<EntityDetail | undefined> {
	try {
		const response = await fetch(
			`${serverUrl()}/api${recordApiPath(kind, slug)}`,
			{ next: { revalidate }, signal: AbortSignal.timeout(TIMEOUT_MS) }
		);
		if (!response.ok) {
			return;
		}
		const body = (await response.json()) as { entity: CompactEntity };
		return expandEntity(body.entity);
	} catch {
		// No card without the record; the page's own links still work.
	}
}

export default async function RecordImage({
	params,
}: {
	params: Promise<{ kind: string; slug: string }>;
}) {
	const { kind: path, slug } = await params;
	const kind = kindFromPath(path);
	const entity = kind ? await record(kind, slug) : undefined;
	if (!(kind && entity)) {
		notFound();
	}
	return shareCard({
		accent: entity.variant?.toUpperCase(),
		chip: KIND_INFO[kind].label.toUpperCase(),
		lines: [entity.name.toUpperCase()],
		note: clipNote(recordDescription(entity)),
	});
}
