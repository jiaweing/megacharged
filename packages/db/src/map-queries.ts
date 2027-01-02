import type {
	AreaMarkers,
	LightMarker,
	LightZone,
	SpawnArea,
} from "@mocodb/game-data/api";
import { artShortcuts, type StoredArt } from "@mocodb/game-data/art";
import type { AreaData, EntityRef, SpawnSite } from "@mocodb/game-data/entity";
import { type EntityKind, isSceneKind } from "@mocodb/game-data/kinds";
import { spawnRules } from "@mocodb/game-data/spawn-rules";

import { getEntity, releasedIndex, resolveVersion } from "./game-queries";
import { GameEntityModel } from "./models/game.model";

/**
 * Map lookups for the map pages: the light marker list of one area, and the
 * areas a monster, boss or event spawns in. Both build on the released-only
 * queries of game-queries.ts.
 */

const SPAWNING_KINDS = new Set<EntityKind>([
	"monster",
	"boss",
	"event",
	"friendly",
]);
const refId = (ref: EntityRef): string => `${ref.kind}:${ref.key}`;

/** Every marker of one released area, rift or dojo, without stats and bounds. */
export async function areaMarkers(
	kind: EntityKind,
	slug: string
): Promise<AreaMarkers | undefined> {
	if (!isSceneKind(kind)) {
		return;
	}
	const entity = await getEntity(kind, slug);
	const map = (entity?.data as AreaData | undefined)?.map;
	if (!(entity && map)) {
		return;
	}
	const markers: LightMarker[] = map.markers.map((marker) => ({
		id: marker.id,
		label: marker.label,
		layer: marker.layer,
		ref: marker.ref ? entity.linked[refId(marker.ref)] : undefined,
		unplaced: marker.unplaced,
		x: marker.x,
		y: marker.y,
	}));
	const zones: LightZone[] = (map.zones ?? []).map((zone) => ({
		center: zone.center,
		circle: zone.circle,
		id: zone.id,
		kind: zone.kind,
		label: zone.label,
		marker: zone.marker,
		rings: zone.rings,
		room: zone.room,
	}));
	return {
		height: map.height,
		markers,
		pixelsPerTile: entity.art?.map?.pixelsPerTile,
		width: map.width,
		zones,
	};
}

/** Released areas, rifts and dojos where a released monster, boss or event spawns. */
export async function spawnAreas(
	kind: EntityKind,
	slug: string
): Promise<SpawnArea[] | undefined> {
	if (!SPAWNING_KINDS.has(kind)) {
		return;
	}
	const version = await resolveVersion();
	const entity = await getEntity(kind, slug);
	if (!(version && entity)) {
		return;
	}
	const sites = (entity.data as { spawns?: SpawnSite[] }).spawns ?? [];
	const index = await releasedIndex(version);
	const areaKeys = [
		...new Map(sites.map((site) => [refId(site.area), site.area])).values(),
	].filter((ref) => index.has(refId(ref)));
	if (areaKeys.length === 0) {
		return [];
	}
	const docs = await GameEntityModel.find(
		{
			$or: areaKeys.map((ref) => ({ key: ref.key, kind: ref.kind })),
			gameVersion: version,
			released: true,
		},
		{
			"art.cover.files": 1,
			"data.map.markers": 1,
			key: 1,
			kind: 1,
			name: 1,
			slug: 1,
			variant: 1,
		}
	).lean();
	const self = refId(entity);
	return docs
		.map((doc) => {
			const own = (
				(doc.data as AreaData | undefined)?.map?.markers ?? []
			).filter((marker) => marker.ref && refId(marker.ref) === self);
			// Unplaced markers have no spot on the map: counted apart, never as pins.
			const markers = own
				.filter((marker) => !marker.unplaced)
				.map((marker) => marker.id);
			return {
				coverUrl: artShortcuts(
					doc.kind as EntityKind,
					doc.slug,
					doc.art as StoredArt | undefined
				).coverUrl,
				kind: doc.kind as EntityKind,
				markerIds: markers,
				markers: markers.length,
				name: doc.name,
				rules: spawnRules(own),
				slug: doc.slug,
				unplaced: own.length - markers.length,
				variant: doc.variant ?? undefined,
			};
		})
		.sort((a, b) => b.markers - a.markers || a.name.localeCompare(b.name));
}
