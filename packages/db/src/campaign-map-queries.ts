import type {
	CampaignMapArea,
	CampaignMarker,
	CampaignMarkers,
} from "@mocodb/game-data/api";
import { entityArt, type StoredArt } from "@mocodb/game-data/art";
import {
	campaignFrame,
	campaignPlace,
	type PlacedArea,
	toCampaignPoint,
} from "@mocodb/game-data/campaign-map";
import type {
	AreaMap,
	CampaignData,
	EntityRef,
	ResolvedRef,
} from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";

import {
	getEntity,
	mapImagePath,
	releasedIndex,
	stripUnreleased,
} from "./game-queries";
import { lightMarker, refId } from "./map-queries";
import { GameEntityModel } from "./models/game.model";

/**
 * The campaign map: the markers of every released area of a campaign on one
 * map, moved into campaign map tiles with the shared transform of
 * @mocodb/game-data/campaign-map. Released records only, like every query.
 */

interface AreaOnMap extends PlacedArea {
	doc: { art?: StoredArt; key: string; kind: string; slug: string };
	map: AreaMap;
	ref: ResolvedRef;
}

const EMPTY: CampaignMarkers = { areas: [], height: 0, markers: [], width: 0 };

export async function campaignMarkers(
	slug: string
): Promise<CampaignMarkers | undefined> {
	const campaign = await getEntity("campaign", slug);
	if (!campaign) {
		return;
	}
	// getEntity already dropped the placements of unreleased areas.
	const placements = (campaign.data as CampaignData).areas;
	if (placements.length === 0) {
		return EMPTY;
	}
	const index = await releasedIndex(campaign.gameVersion);
	const resolve = (ref: EntityRef): ResolvedRef | undefined => {
		const hit = index.get(refId(ref));
		return hit ? { ...ref, ...hit } : undefined;
	};
	const docs = await GameEntityModel.find(
		{
			$or: placements.map(({ area }) => ({ key: area.key, kind: area.kind })),
			gameVersion: campaign.gameVersion,
			released: true,
		},
		{ art: 1, "data.map": 1, key: 1, kind: 1, slug: 1 }
	).lean();
	const byRef = new Map(docs.map((doc) => [`${doc.kind}:${doc.key}`, doc]));
	const areas: AreaOnMap[] = [];
	for (const placement of placements) {
		const doc = byRef.get(refId(placement.area));
		const ref = resolve(placement.area);
		const data = doc?.data as { map?: AreaMap } | undefined;
		if (!(doc && ref && data?.map)) {
			continue;
		}
		// Markers that point at an unreleased record go, as on the area's own map.
		const map = stripUnreleased(data.map, index) as AreaMap;
		areas.push({
			doc: {
				art: (doc.art ?? undefined) as StoredArt | undefined,
				key: doc.key,
				kind: doc.kind,
				slug: doc.slug,
			},
			map,
			mapHeight: map.height,
			mapWidth: map.width,
			placement,
			ref,
		});
	}
	const frame = campaignFrame(areas);
	if (!frame) {
		return EMPTY;
	}
	const out: CampaignMarkers = {
		areas: [],
		height: frame.height,
		markers: [],
		width: frame.width,
	};
	for (const area of areas) {
		const place = campaignPlace(area, frame);
		const kind = area.doc.kind as EntityKind;
		const mapArea: CampaignMapArea = {
			...place,
			mapArtUrl: entityArt(kind, area.doc.slug, area.doc.art)?.map?.url,
			mapImageUrl: mapImagePath(kind, area.doc.slug),
			ref: area.ref,
		};
		out.areas.push(mapArea);
		for (const marker of area.map.markers) {
			const light = lightMarker(marker, resolve);
			const point = toCampaignPoint(light, place);
			const moved: CampaignMarker = { ...light, ...point, area: area.doc.slug };
			out.markers.push(moved);
		}
	}
	return out;
}
