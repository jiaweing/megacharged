import type {
	StoryQuestItem,
	StoryQuestList,
	StoryQuestMap,
} from "@mocodb/game-data/api";
import { entityArt } from "@mocodb/game-data/art";
import type { EntityRef } from "@mocodb/game-data/entity";
import {
	type EntityKind,
	SCENE_KINDS,
	type SceneKind,
} from "@mocodb/game-data/kinds";
import { refId } from "@mocodb/game-data/public-view";
import { questPlaces } from "@mocodb/game-data/story-quest";

import {
	byNameAndVariant,
	mapImagePath,
	type ReleasedIndex,
	releasedIndex,
	resolveVersion,
} from "./game-queries";
import { GameEntityModel } from "./models/game.model";
import {
	listQuestlines,
	type QuestFilterRefs,
	releasedQuestItems,
	sameRef,
	storyQuestForm,
} from "./questline-queries";

/**
 * Story quests and questlines for the campaign map: every released one, or
 * the ones of one campaign or one area, rift or dojo. Built on the
 * released-only helpers of game-queries.ts, so hidden steps' places and
 * hidden records never leave the API.
 */

export interface StoryQuestFilter {
	/** Slug of a released campaign: quests whose places are in it. */
	campaign?: string;
	/** Slug of a released area, rift or dojo, with its kind. */
	place?: { kind: SceneKind; slug: string };
	version?: string;
}

/** The key of a released record of one kind by its slug. */
async function releasedRef(
	kind: EntityKind,
	slug: string,
	gameVersion: string
): Promise<EntityRef | undefined> {
	const doc = await GameEntityModel.findOne(
		{ gameVersion, kind, released: true, slug },
		{ key: 1 }
	).lean();
	return doc ? { key: doc.key, kind } : undefined;
}

const byOrder = (a: StoryQuestItem, b: StoryQuestItem): number =>
	(a.data.orderNumber ?? Number.POSITIVE_INFINITY) -
		(b.data.orderNumber ?? Number.POSITIVE_INFINITY) || byNameAndVariant(a, b);

/** Released story quests by OrderNumber, then name, through the filter. */
async function listStoryQuestItems(
	gameVersion: string,
	index: ReleasedIndex,
	{ campaign, place }: QuestFilterRefs
): Promise<StoryQuestItem[]> {
	const items = await releasedQuestItems(
		"storyQuest",
		gameVersion,
		index,
		storyQuestForm
	);
	return items
		.filter(
			(quest) =>
				(!campaign ||
					quest.data.campaigns.some((ref) => sameRef(ref, campaign))) &&
				(!place ||
					questPlaces(quest.data.steps).some((item) =>
						sameRef(item.area, place)
					))
		)
		.sort(byOrder);
}

/**
 * Released story quests and questlines. Undefined when a filter names no
 * released record; empty lists when no version is live.
 */
export async function listStoryQuests(
	filter: StoryQuestFilter = {}
): Promise<StoryQuestList | undefined> {
	const version = await resolveVersion(filter.version);
	if (!version) {
		return { maps: {}, questlines: [], quests: [] };
	}
	const refs: QuestFilterRefs = {
		campaign: filter.campaign
			? await releasedRef("campaign", filter.campaign, version)
			: undefined,
		place: filter.place
			? await releasedRef(filter.place.kind, filter.place.slug, version)
			: undefined,
	};
	if ((filter.campaign && !refs.campaign) || (filter.place && !refs.place)) {
		return;
	}
	const index = await releasedIndex(version);
	const quests = await listStoryQuestItems(version, index, refs);
	const questlines = await listQuestlines(version, index, refs);
	return {
		maps: await placeMaps(
			[
				...quests.flatMap((quest) =>
					questPlaces(quest.data.steps).map((item) => item.area)
				),
				...questlines.flatMap((questline) => questline.data.areas),
			],
			version
		),
		questlines,
		quests,
	};
}

/** Map pictures of released places by "kind:key", the way getEntity gives them. */
async function placeMaps(
	places: EntityRef[],
	gameVersion: string
): Promise<Record<string, StoryQuestMap>> {
	if (places.length === 0) {
		return {};
	}
	const docs = await GameEntityModel.find(
		{
			gameVersion,
			key: { $in: [...new Set(places.map((place) => place.key))] },
			kind: { $in: [...SCENE_KINDS] },
			released: true,
		},
		{ art: 1, "data.map.width": 1, key: 1, kind: 1, slug: 1 }
	).lean();
	const wanted = new Set(places.map((place) => refId(place.kind, place.key)));
	const maps: Record<string, StoryQuestMap> = {};
	for (const doc of docs) {
		const kind = doc.kind as SceneKind;
		const id = refId(kind, doc.key);
		const mapArtUrl = entityArt(kind, doc.slug, doc.art ?? undefined)?.map?.url;
		const hasMap = (doc.data as { map?: unknown } | undefined)?.map;
		if (!(wanted.has(id) && (mapArtUrl || hasMap))) {
			continue;
		}
		maps[id] = {
			...(mapArtUrl ? { mapArtUrl } : {}),
			...(hasMap ? { mapImageUrl: mapImagePath(kind, doc.slug) } : {}),
		};
	}
	return maps;
}
