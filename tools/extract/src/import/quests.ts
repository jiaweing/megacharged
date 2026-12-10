import type { AreaData, EntityRef, MapMarker } from "@mocodb/game-data/entity";
import { isSceneKind } from "@mocodb/game-data/kinds";
import type {
	QuestlineDetails,
	QuestlineStep,
} from "@mocodb/game-data/questline";
import type { QuestPlace } from "@mocodb/game-data/story-quest";

import {
	type DraftEntity,
	defined,
	draftEntity,
	refKey,
} from "./entity-factory";
import { GEAR_RECORD_KINDS } from "./gear";
import { type ExtractedData, str } from "./load";
import { questlineSteps } from "./quest-script";
import { type MapQuestContext, questStep } from "./quest-steps";
import { QuestText } from "./quest-text";
import { sceneKind } from "./scene-kind";
import { BATTLE_SCENES, sceneMapName } from "./scene-release";

export const QUESTLINES = "csv_logic/questlines";

/** The scene records built before the questlines, by "kind:key". */
type SceneRecords = Map<string, { data: AreaData; released: boolean }>;

interface QuestlineSteps {
	maps: string[];
	steps: QuestlineStep[];
}

/** Area, rift and dojo refs of every map scene, in battle_scenes.csv order. */
export function areasByMap(data: ExtractedData): Map<string, EntityRef[]> {
	const byMap = new Map<string, EntityRef[]>();
	for (const entry of data.table(BATTLE_SCENES).entries) {
		const row = entry.rows[0] ?? {};
		const scene = sceneMapName(row);
		const kind = sceneKind(entry.name, row);
		if (scene && kind) {
			byMap.set(scene, [
				...(byMap.get(scene) ?? []),
				{ key: entry.name, kind },
			]);
		}
	}
	return byMap;
}

/** Where a map's steps are: its first released scene record, else its first one. */
function mapPlace(
	scenes: SceneRecords,
	mapName: string,
	refs: EntityRef[]
): { markers: Map<string, MapMarker>; place?: QuestPlace } {
	const built = refs.filter((ref) => scenes.has(refKey(ref)));
	const area =
		built.find((ref) => scenes.get(refKey(ref))?.released) ?? built[0];
	const record = area ? scenes.get(refKey(area)) : undefined;
	if (!(area && record)) {
		return { markers: new Map() };
	}
	return {
		markers: new Map(
			(record.data.map?.markers ?? []).map((marker) => [marker.id, marker])
		),
		place: defined({ area, campaign: record.data.campaign, scene: mapName }),
	};
}

/** `key`, made unique within its questline by a -2, -3 suffix in step order. */
function uniqueKey(entry: QuestlineSteps, key: string): string {
	const used = new Set(entry.steps.map((step) => step.key));
	let unique = key;
	for (let n = 2; used.has(unique); n += 1) {
		unique = `${key}-${n}`;
	}
	return unique;
}

/** The scene and gear records the steps link to. */
function builtLinks(built: DraftEntity[]): {
	gear: Map<string, EntityRef>;
	scenes: SceneRecords;
} {
	const scenes: SceneRecords = new Map();
	const gear = new Map<string, EntityRef>();
	for (const entity of built) {
		if (isSceneKind(entity.kind)) {
			scenes.set(refKey(entity), {
				data: entity.data as AreaData,
				released: entity.released,
			});
		} else if (GEAR_RECORD_KINDS.has(entity.kind)) {
			gear.set(entity.key, { key: entity.key, kind: entity.kind });
		}
	}
	return { gear, scenes };
}

/** Reads every map once and groups the quest steps by questline name. */
function stepsByQuestline(
	data: ExtractedData,
	built: DraftEntity[],
	mapAreas: Map<string, EntityRef[]>
): Map<string, QuestlineSteps> {
	const { gear, scenes } = builtLinks(built);
	const text = new QuestText(data);
	const found = new Map<string, QuestlineSteps>();
	for (const mapName of data.manifest.maps) {
		const map = data.map(mapName);
		const steps = map ? questlineSteps(map) : [];
		if (!map || steps.length === 0) {
			continue;
		}
		const ctx: MapQuestContext = {
			data,
			gear,
			map,
			text,
			...mapPlace(scenes, mapName, mapAreas.get(mapName) ?? []),
		};
		for (const step of steps) {
			const name = step.questline ?? "";
			const entry = found.get(name) ?? { maps: [], steps: [] };
			const builtStep = questStep(ctx, step);
			if (builtStep) {
				entry.steps.push({
					...builtStep,
					key: uniqueKey(entry, builtStep.key),
				});
			}
			if (!entry.maps.includes(mapName)) {
				entry.maps.push(mapName);
			}
			found.set(name, entry);
		}
	}
	return found;
}

/**
 * Questlines with their steps, read from the quest scripts inside the map
 * files. `built` are the records built before them: the scenes (release,
 * campaign and map markers of each step's place) and the gear (reward links).
 */
export function buildQuestlines(
	data: ExtractedData,
	built: DraftEntity[]
): DraftEntity[] {
	const releasedAreas = new Set(
		built
			.filter((entity) => isSceneKind(entity.kind) && entity.released)
			.map((entity) => refKey(entity))
	);
	const mapAreas = areasByMap(data);
	const steps = stepsByQuestline(data, built, mapAreas);
	const entities: DraftEntity[] = [];
	// Builds from before questlines (8.x) have no questline table.
	for (const entry of data.optionalTable(QUESTLINES).entries) {
		const found = steps.get(entry.name) ?? { maps: [], steps: [] };
		const areas = found.maps.flatMap((mapName) => mapAreas.get(mapName) ?? []);
		const shownAreas = areas.filter((area) => releasedAreas.has(refKey(area)));
		const row = entry.rows[0] ?? {};
		const name = data.text(row.TID);
		const released =
			Boolean(name) && found.steps.length > 0 && shownAreas.length > 0;
		const questData: QuestlineDetails = defined({
			areas,
			campaign: found.steps.find((step) => step.place?.campaign)?.place
				?.campaign,
			steps: found.steps,
		});
		entities.push(
			draftEntity({
				data: questData,
				gameVersion: data.manifest.gameVersion,
				key: entry.name,
				keywords: found.steps.map((step) => step.text),
				kind: "questline",
				name: name ?? entry.name,
				nameKey: str(row.TID),
				refs: shownAreas.length > 0 ? shownAreas : areas,
				release: released
					? {
							released: true,
							rule: "quest steps in a released area's map script, has an English name",
						}
					: {
							released: false,
							rule: "hidden: no English name or no steps in a released area",
						},
				stats: [
					{
						label: "Steps",
						source: "map script quests",
						value: found.steps.length,
					},
				],
			})
		);
	}
	return entities;
}
