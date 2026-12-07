import type { QuestListItem, QuestlineItem } from "@mocodb/game-data/api";
import type { EntityRef } from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";
import {
	isQuestlineDetails,
	type QuestlineDetails,
} from "@mocodb/game-data/questline";
import type { StoryQuestData } from "@mocodb/game-data/story-quest";

import { byNameAndVariant, linkData, type ReleasedIndex } from "./game-queries";
import { GameEntityModel } from "./models/game.model";

/** The released records a GET /api/quests filter names. */
export interface QuestFilterRefs {
	campaign?: EntityRef;
	place?: EntityRef;
}

export const sameRef = (a: EntityRef | undefined, b: EntityRef): boolean =>
	a?.kind === b.kind && a.key === b.key;

/**
 * Released records of one quest kind as list items, with references to
 * hidden records taken out of `data` and the released ones in `linked`.
 * `accept` tells the stored data of the expected form from older forms.
 */
export async function releasedQuestItems<TData>(
	kind: EntityKind,
	gameVersion: string,
	index: ReleasedIndex,
	accept: (data: unknown) => data is TData
): Promise<QuestListItem<TData>[]> {
	const docs = await GameEntityModel.find(
		{ gameVersion, kind, released: true },
		{ data: 1, key: 1, name: 1, slug: 1, variant: 1 }
	).lean();
	return docs.flatMap((doc) => {
		if (!accept(doc.data)) {
			return [];
		}
		const { data, linked } = linkData(doc.data, index);
		return [
			{
				data,
				key: doc.key,
				linked,
				name: doc.name,
				slug: doc.slug,
				variant: doc.variant ?? undefined,
			},
		];
	});
}

const isObject = (data: unknown): data is object =>
	typeof data === "object" && data !== null;

const richForm = (data: unknown): data is QuestlineDetails =>
	isObject(data) && isQuestlineDetails(data as QuestlineDetails);

/** Stored story quest data: an object with its steps. */
export const storyQuestForm = (data: unknown): data is StoryQuestData =>
	isObject(data) && Array.isArray((data as Partial<StoryQuestData>).steps);

/**
 * Released questlines by name. A campaign filter keeps the questlines of that
 * campaign (their own or a step place's), a place filter the ones with a step
 * in that area, rift or dojo. Records of a version imported before questlines
 * stored their rich form are left out until that version is imported again.
 */
export async function listQuestlines(
	gameVersion: string,
	index: ReleasedIndex,
	{ campaign, place }: QuestFilterRefs
): Promise<QuestlineItem[]> {
	const items = await releasedQuestItems(
		"questline",
		gameVersion,
		index,
		richForm
	);
	return items
		.filter(
			({ data }) =>
				(!campaign ||
					sameRef(data.campaign, campaign) ||
					data.steps.some((step) => sameRef(step.place?.campaign, campaign))) &&
				(!place || data.areas.some((area) => sameRef(area, place)))
		)
		.sort(byNameAndVariant);
}
