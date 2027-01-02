import type {
	AreaData,
	EntityRef,
	LandmarkData,
} from "@mocodb/game-data/entity";
import { displayName, plainGameText } from "@mocodb/game-data/text";

import { type DraftEntity, draftEntity, rehash } from "./entity-factory";
import { type ExtractedData, str } from "./load";
import { type NamedItem, resolveSameNames } from "./same-names";
import { ACHIEVEMENTS } from "./targets";

/**
 * Landmarks: the places of an area the game's bestiary has a page for, found
 * by walking up to them. They are rows of achievements.csv named after their
 * English texts: "TID_<map>_landmark_<n>" is the story of the place and the
 * same with "_name" its name (the rows of second and later landmarks carry
 * the "_name" key as their row name). `<map>` is the area's map file, the
 * `scene` of an area record.
 *
 * The older rows "Bestiary_Landmark_ExplorationMap01_..." belong to a map
 * the game only tests, so they stay hidden. No map file says where a
 * landmark stands, so they have no pin: the area's page lists them.
 *
 * Released: an English name and a released area on its map.
 */

const LANDMARK_ROW = /^(TID_(.+)_landmark_\d+)(?:_name)?$/i;
const OTHER_LANDMARK_ROW = /_landmark_/i;
const NAME_SUFFIX = "_name";

interface LandmarkItem extends NamedItem {
	/** The released areas on its map. */
	areas: DraftEntity[];
	description?: string;
	descriptionKey?: string;
	nameKey?: string;
}

const refOf = ({ key, kind }: DraftEntity): EntityRef => ({ key, kind });

/** Released areas by map file name, in lower case. */
function areasByMap(
	entities: readonly DraftEntity[]
): Map<string, DraftEntity[]> {
	const out = new Map<string, DraftEntity[]>();
	for (const entity of entities) {
		if (entity.kind !== "area" || !entity.released) {
			continue;
		}
		const map = (entity.data as AreaData).scene.toLowerCase();
		out.set(map, [...(out.get(map) ?? []), entity]);
	}
	return out;
}

function landmarkItems(
	data: ExtractedData,
	entities: readonly DraftEntity[]
): LandmarkItem[] {
	const byMap = areasByMap(entities);
	const items: LandmarkItem[] = [];
	for (const { name: key, rows } of data.optionalTable(ACHIEVEMENTS).entries) {
		const own = LANDMARK_ROW.exec(key);
		if (!(own || OTHER_LANDMARK_ROW.test(key))) {
			continue;
		}
		const [, base, map = ""] = own ?? [];
		const nameKey = base
			? `${base}${NAME_SUFFIX}`
			: str(rows[0]?.ScientificName);
		const descriptionKey = base ?? str(rows[0]?.SillyDescription);
		const name = data.text(nameKey);
		const story = data.text(descriptionKey);
		const areas = byMap.get(map.toLowerCase()) ?? [];
		const blockers = [
			...(name ? [] : ["no English name"]),
			...(areas.length > 0 ? [] : ["its map is not released"]),
		];
		items.push({
			areas,
			...(story ? { description: plainGameText(story) } : {}),
			descriptionKey,
			key,
			name: displayName(name ?? key),
			nameKey,
			release:
				blockers.length === 0
					? { released: true, rule: "landmark of a released area" }
					: { released: false, rule: `hidden: ${blockers.join(", ")}` },
		});
	}
	resolveSameNames(items, (group) =>
		group.map(({ areas }) => areas[0]?.name ?? "")
	);
	return items;
}

/**
 * Landmark records, and the list of them on each area (AreaData
 * `landmarks`). Run after the area records exist.
 */
export function buildLandmarks(
	data: ExtractedData,
	entities: DraftEntity[]
): DraftEntity[] {
	const lists = new Map<DraftEntity, EntityRef[]>();
	const records = landmarkItems(data, entities).map((item) => {
		const [area] = item.areas;
		const record = draftEntity({
			data: (area ? { area: refOf(area) } : {}) satisfies LandmarkData,
			description: item.description,
			descriptionKey: item.descriptionKey,
			gameVersion: data.manifest.gameVersion,
			key: item.key,
			keywords: ["landmark", area?.name ?? ""],
			kind: "landmark",
			name: item.name,
			nameKey: item.nameKey,
			release: item.release,
			...(item.variant ? { variant: item.variant } : {}),
		});
		if (record.released) {
			for (const place of item.areas) {
				lists.set(place, [...(lists.get(place) ?? []), refOf(record)]);
			}
		}
		return record;
	});
	for (const [area, landmarks] of lists) {
		area.data = { ...(area.data as AreaData), landmarks };
		rehash(area);
	}
	return records;
}
