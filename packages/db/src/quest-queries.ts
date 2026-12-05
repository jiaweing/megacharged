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
import {
	questPlaces,
	type StoryQuestData,
} from "@mocodb/game-data/story-quest";

import {
	byNameAndVariant,
	linkData,
	mapImagePath,
	refId,
	releasedIndex,
	resolveVersion,
} from "./game-queries";
import { GameEntityModel } from "./models/game.model";

/**
 * Story quests for the campaign map: every released story quest, or the ones
 * of one campaign or one area, rift or dojo. Built on the released-only
 * helpers of game-queries.ts, so hidden steps' places and hidden records
 * never leave the API.
 */

export interface StoryQuestFilter {
	/** Slug of a released campaign: quests whose places are in it. */
	campaign?: string;
	/** Slug of a released area, rift or dojo, with its kind. */
	place?: { kind: SceneKind; slug: string };
	version?: string;
}

const sameRef = (a: EntityRef | undefined, b: EntityRef): boolean =>
	a?.kind === b.kind && a.key === b.key;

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

/**
 * Released story quests by OrderNumber, then name. Undefined when a filter
 * names no released record; an empty list when no version is live.
 */
export async function listStoryQuests(
	filter: StoryQuestFilter = {}
): Promise<StoryQuestList | undefined> {
	const version = await resolveVersion(filter.version);
	if (!version) {
		return { maps: {}, quests: [] };
	}
	const campaign = filter.campaign
		? await releasedRef("campaign", filter.campaign, version)
		: undefined;
	const place = filter.place
		? await releasedRef(filter.place.kind, filter.place.slug, version)
		: undefined;
	if ((filter.campaign && !campaign) || (filter.place && !place)) {
		return;
	}
	const docs = await GameEntityModel.find(
		{ gameVersion: version, kind: "storyQuest", released: true },
		{ data: 1, key: 1, name: 1, slug: 1, variant: 1 }
	).lean();
	const index = await releasedIndex(version);
	const quests = docs
		.map((doc): StoryQuestItem => {
			const { data, linked } = linkData(doc.data as StoryQuestData, index);
			return {
				data,
				key: doc.key,
				linked,
				name: doc.name,
				slug: doc.slug,
				variant: doc.variant ?? undefined,
			};
		})
		.filter(
			(quest) =>
				(!campaign ||
					quest.data.campaigns.some((ref) => sameRef(ref, campaign))) &&
				(!place ||
					questPlaces(quest.data.steps).some((item) =>
						sameRef(item.area, place)
					))
		);
	return {
		maps: await placeMaps(
			quests.flatMap((quest) =>
				questPlaces(quest.data.steps).map((item) => item.area)
			),
			version
		),
		quests: quests.sort(byOrder),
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
