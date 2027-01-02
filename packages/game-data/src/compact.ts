import type { DiffChange, EntityDetail, VersionDiff } from "./api";
import type { AreaData, AreaMap, MapMarker, Stat } from "./entity";
import type { FieldChange } from "./field-diff";
import { type EntityKind, isSceneKind } from "./kinds";

/**
 * The smaller form of the largest API answers, for the site: asked for with
 * `?form=compact`. Without it, GET /api/entities/:kind/:slug and
 * GET /api/diff/:version answer as they always have.
 *
 * The site's server keeps an answer only up to 2 MB, and a big area went over
 * it: 80% of its 2.5 MB was the stats of its markers, 41 different lists
 * written out 2,818 times.
 */

export const COMPACT_FORM = "compact";
const COMPACT_QUERY = `?form=${COMPACT_FORM}`;

/** A marker that names its stats by their place in `CompactMap.statSheets`. */
export type CompactMarker = Omit<MapMarker, "stats"> & { sheet: number };

export type CompactMap = Omit<AreaMap, "markers"> & {
	markers: CompactMarker[];
	/** Every different list of marker stats, once. */
	statSheets: Stat[][];
};

export type CompactSceneData = Omit<AreaData, "map"> & { map: CompactMap };

/** A record whose map, when it has one, holds each list of marker stats once. */
export type CompactEntity = Omit<EntityDetail, "data"> & {
	data: EntityDetail["data"] | CompactSceneData;
};

/**
 * Path under /api of one record as the site asks for it; `expandEntity` reads
 * the answer. Only places have a map, so only they ask for the compact form.
 */
export function recordApiPath(kind: EntityKind, slug: string): string {
	const path = `/entities/${kind}/${encodeURIComponent(slug)}`;
	return isSceneKind(kind) ? `${path}${COMPACT_QUERY}` : path;
}

/** Path under /api of one version's changes as the site asks for them. */
export const diffApiPath = (version: string): string =>
	`/diff/${encodeURIComponent(version)}${COMPACT_QUERY}`;

/** The compact form of a record. Nothing is left out; a record without a map stays as it is. */
export function compactEntity(entity: EntityDetail): CompactEntity {
	const data = entity.data as AreaData;
	const { map } = data;
	if (!(isSceneKind(entity.kind) && map)) {
		return entity;
	}
	const sheetOf = new Map<string, number>();
	const statSheets: Stat[][] = [];
	const markers = map.markers.map(({ stats, ...marker }): CompactMarker => {
		const id = JSON.stringify(stats);
		let sheet = sheetOf.get(id);
		if (sheet === undefined) {
			sheet = statSheets.push(stats) - 1;
			sheetOf.set(id, sheet);
		}
		return { ...marker, sheet };
	});
	return { ...entity, data: { ...data, map: { ...map, markers, statSheets } } };
}

/**
 * The full record out of either form, so a site newer than the API it reads
 * still works. Markers with the same stats share one list: read it, never
 * change it.
 */
export function expandEntity(entity: CompactEntity): EntityDetail {
	const data = entity.data as CompactSceneData;
	const compact = data.map as CompactMap | undefined;
	// Absent in a full answer and in a record without a map.
	if (!compact?.statSheets) {
		return entity as EntityDetail;
	}
	const { markers, statSheets, ...map } = compact;
	const full: AreaData = {
		...data,
		map: {
			...map,
			markers: markers.map(
				({ sheet, ...marker }): MapMarker => ({
					...marker,
					stats: statSheets[sheet] ?? [],
				})
			),
		},
	};
	return { ...entity, data: full };
}

const MAP_FIELD = "data.map";

const isMapChange = ({ path }: FieldChange): boolean =>
	path === MAP_FIELD || path.startsWith(`${MAP_FIELD}.`);

/** A change with its map fields told as one change of the map, without values. */
function compactChange(change: DiffChange): DiffChange {
	const { fields } = change;
	if (!fields?.some(isMapChange)) {
		return change;
	}
	return {
		...change,
		fields: [
			...fields.filter((field) => !isMapChange(field)),
			{ path: MAP_FIELD },
		],
	};
}

/**
 * The compact form of a diff. A page says only that a map changed, never
 * which marker, so each record's map changes become one.
 */
export const compactDiff = (diff: VersionDiff): VersionDiff => ({
	...diff,
	changed: diff.changed.map(compactChange),
});
