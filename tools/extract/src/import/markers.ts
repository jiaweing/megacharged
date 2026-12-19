import type {
	AreaMap,
	EntityRef,
	MapMarker,
	MarkerLayer,
	Stat,
} from "@mocodb/game-data/entity";
import type { Ring } from "@mocodb/game-data/geometry/ring";
import { isNotLiveKey } from "@mocodb/game-data/release";
import { displayName } from "@mocodb/game-data/text";
import type { CsvRow } from "../csv";
import { characterGroup, friendlyGroup, ownName } from "./characters";
import { statsFrom } from "./entity-factory";
import { planKeySwatches } from "./key-swatches";
import type { ExtractedData, ExtractedMap } from "./load";
import { drawnGround, pinsOnGround } from "./onto-ground";
import { randomEventSpawns } from "./rift-details";
import { type ZoneCreature, zoneCreatures } from "./zone-creatures";
import {
	buildMapZones,
	encountersOf,
	fogLabel,
	fogMarkerId,
	prefabLabel,
} from "./zones";

/** zones.csv columns shown on a spawn marker. */
export const ZONE_STAT_COLUMNS = [
	"Level",
	"NPCSpawnFrequencySec",
	"SpawnFrequencyOffsetSeconds",
	"MinimumBlockedSeconds",
	"NPCCountPercent",
	"SpawnChancePercent",
	"EliteChance",
	"MegaEliteChance",
	"IsAmbush",
	"PatrolChance",
	"NPCWeight",
] as const;

/** Source of the card line that names the other creatures of a shared spawn zone. */
export const SHARED_SPOT_SOURCE = "map shared spot";

/** A creature of a zone with the record it belongs to. */
interface SpotCreature extends ZoneCreature {
	group: EntityRef;
}

/**
 * The creatures of a zone that have a record, every row kept (the creature
 * pages list each character), and the ones the spot shows: one per record,
 * with the stats of its first row.
 */
function spotCreatures(
	data: ExtractedData,
	zone: string | undefined
): { all: SpotCreature[]; shown: SpotCreature[] } {
	const all: SpotCreature[] = [];
	for (const creature of zoneCreatures(data, zone)) {
		const group = characterGroup(data, creature.character);
		if (group) {
			all.push({ ...creature, group });
		}
	}
	const seen = new Set<string>();
	const shown = all.filter(({ group }) => {
		const id = `${group.kind}:${group.key}`;
		if (seen.has(id)) {
			return false;
		}
		seen.add(id);
		return true;
	});
	return { all, shown };
}

/** Marker ids of a spot: the first creature keeps the spot's own id, so old links still open it. */
const spotMarkerId = (spot: string, index: number): string =>
	index === 0 ? spot : `${spot}-${index + 1}`;

/** Legend labels come from the game's own map legend texts. */
export const LEGEND_TIDS: Record<MarkerLayer, string[]> = {
	boss: ["TID_MAP_LEGEND_BOSS"],
	campaignBoss: ["TID_PORTAL_WORLD_TYPE_CAMPAIGN", "TID_MAP_LEGEND_BOSS"],
	chaosFog: ["TID_MSL_ENCOUNTER_BANNER_NAME"],
	event: ["TID_MAP_LEGEND_MOCO_EVENT_TARGET"],
	friendly: ["TID_MAP_LEGEND_FRIENDLY"],
	monster: ["TID_MAP_LEGEND_ENEMY"],
	poi: ["TID_MAP_LEGEND_NEW_LOCATION_MARKER"],
};

export const legendFor = (data: ExtractedData): Record<MarkerLayer, string> => {
	const legend = {} as Record<MarkerLayer, string>;
	for (const [layer, tids] of Object.entries(LEGEND_TIDS) as [
		MarkerLayer,
		string[],
	][]) {
		legend[layer] = displayName(
			tids.map((tid) => data.text(tid) ?? "").join(" ")
		);
	}
	return legend;
};

/** One monster, boss, event or friendly spawn found on a map, used for the creature pages. */
export interface SpawnFound {
	character: string;
	encounter: boolean;
	group: EntityRef;
	/** A random map event of the scene (rift-details.ts randomEventSpawns), not a zone. */
	randomEvent?: true;
	/** Only a key swatch of the zone is painted: listed, not a placement. */
	unplaced?: true;
	zone: string;
}

/** Points of a ring that is just a box: its bounds already say all of it. */
const BOX_RING_LENGTH = 8;

/** A spawn patch's outline, left out when it is one plain box (`bounds` draws that). */
const shapedOutline = (outline: Ring[] | undefined): Ring[] | undefined =>
	outline && !(outline.length === 1 && outline[0]?.length === BOX_RING_LENGTH)
		? outline
		: undefined;

const layerFor = (group: EntityRef, campaign: boolean): MarkerLayer => {
	if (group.kind === "event" || group.kind === "friendly") {
		return group.kind;
	}
	if (group.kind === "boss") {
		return campaign ? "campaignBoss" : "boss";
	}
	return "monster";
};

export interface SceneMarkers {
	map: AreaMap;
	spawns: SpawnFound[];
}

/** Builds the markers of one map scene from its zones, encounters and prefabs. */
export function buildSceneMarkers(
	data: ExtractedData,
	map: ExtractedMap,
	campaign: boolean,
	tilePixels: number,
	legend: Record<MarkerLayer, string>,
	/** The scene's battle_scenes.csv row, for its random events. */
	sceneRow?: CsvRow
): SceneMarkers {
	const markers: MapMarker[] = [];
	const spawns: SpawnFound[] = [];
	const nameOf = (group: EntityRef, character: string): string =>
		(group.kind === "event"
			? data.text(data.table("csv_logic/characters").row(character)?.EventTID)
			: ownName(data, character)) ?? character;

	// An event's friendly (a spirit of "Spirit Frenzy!") is listed on its own
	// record as well; the map keeps the one event marker.
	const spawnGroups = (group: EntityRef, character: string): EntityRef[] => {
		const friend =
			group.kind === "event" ? friendlyGroup(data, character) : undefined;
		return friend ? [group, friend] : [group];
	};

	/**
	 * A zone's stats from the creature's own row; on a zone of several
	 * creatures also its weight and the names of the others.
	 */
	const zoneStats = (creature: SpotCreature, shown: SpotCreature[]): Stat[] => {
		const shared = shown.length > 1;
		const stats = statsFrom(
			creature.row,
			"zones",
			shared
				? ZONE_STAT_COLUMNS
				: ZONE_STAT_COLUMNS.filter((column) => column !== "NPCWeight")
		);
		if (shared) {
			stats.push({
				label: "Shares this spot with",
				source: SHARED_SPOT_SOURCE,
				value: shown
					.filter((other) => other !== creature)
					.map((other) => displayName(nameOf(other.group, other.character)))
					.join(", "),
			});
		}
		return stats;
	};

	const swatches = planKeySwatches(data, map);
	map.zones.forEach((placement, index) => {
		if (swatches.drop.has(index)) {
			return;
		}
		const { all, shown } = spotCreatures(data, placement.zone);
		const unplaced = swatches.unplaced.has(index) ? true : undefined;
		for (const { character, group } of all) {
			for (const found of spawnGroups(group, character)) {
				spawns.push({
					character,
					encounter: false,
					group: found,
					unplaced,
					zone: placement.zone,
				});
			}
		}
		// A zone of several creatures is one spot with a marker for each: the
		// same place, shape and `spot`, so the map counts the place once.
		const spot = `z${index}`;
		shown.forEach((creature, creatureIndex) => {
			const { character, group } = creature;
			markers.push({
				bounds:
					placement.tiles > 1 && !unplaced
						? {
								maxX: placement.maxX + 1,
								maxY: placement.maxY + 1,
								minX: placement.minX,
								minY: placement.minY,
								tiles: placement.tiles,
							}
						: undefined,
				id: spotMarkerId(spot, creatureIndex),
				label: displayName(nameOf(group, character)),
				layer: layerFor(group, campaign),
				outline:
					placement.tiles > 1 && !unplaced
						? shapedOutline(placement.outline)
						: undefined,
				ref: group,
				spot: shown.length > 1 ? spot : undefined,
				stats: zoneStats(creature, shown),
				unplaced,
				x: placement.x,
				y: placement.y,
				zone: placement.zone,
			});
		});
	});

	encountersOf(map).forEach((encounter, index) => {
		const fogId = fogMarkerId(encounter, index);
		const spawners = encounter.spawners ?? [];
		const [nx, ny] = encounter.nexus ?? encounter.lobby?.[0] ?? [];
		if (typeof nx === "number" && typeof ny === "number") {
			const stats: Stat[] = [
				{
					label: "Spawners",
					source: "map script.encounters.spawners",
					value: spawners.length,
				},
			];
			if (typeof encounter.energyCost === "number") {
				stats.push({
					label: "Energy cost",
					source: "map script.encounters.energyCost",
					value: encounter.energyCost,
				});
			}
			markers.push({
				id: fogId,
				label: fogLabel(data, encounter, index),
				layer: "chaosFog",
				stats,
				x: nx + 0.5,
				y: ny + 0.5,
			});
		}
		spawners.forEach((spawner, spawnerIndex) => {
			if (!spawner.zone) {
				return;
			}
			const { all, shown } = spotCreatures(data, spawner.zone);
			for (const { character, group } of all) {
				for (const found of spawnGroups(group, character)) {
					spawns.push({
						character,
						encounter: true,
						group: found,
						zone: spawner.zone,
					});
				}
			}
			const { x, y } = spawner;
			if (typeof x !== "number" || typeof y !== "number") {
				return;
			}
			// Only bosses of an encounter get a pin; a spawner of several bosses is one spot.
			const bosses = shown.filter(({ group }) => group.kind === "boss");
			const spot = `${fogId}b${spawnerIndex}`;
			bosses.forEach((creature, creatureIndex) => {
				const { character, group } = creature;
				markers.push({
					id: spotMarkerId(spot, creatureIndex),
					label: displayName(nameOf(group, character)),
					layer: campaign ? "campaignBoss" : "boss",
					ref: group,
					spot: bosses.length > 1 ? spot : undefined,
					stats: [
						{
							label: "Chaos Fog encounter",
							source: "map script.encounters.code",
							value: encounter.code ?? index + 1,
						},
						...zoneStats(creature, bosses),
					],
					x: x + 0.5,
					y: y + 0.5,
					zone: spawner.zone,
				});
			});
		});
	});

	// Random map events have no fixed spot: listed with the map, no pin. Their
	// ids start with "r": "e" is a Chaos Fog's (quest steps look those up).
	const events = new Set<string>();
	for (const { character, group } of sceneRow
		? randomEventSpawns(data, sceneRow)
		: []) {
		if (events.has(character)) {
			continue;
		}
		events.add(character);
		markers.push({
			id: `r${events.size}`,
			label: displayName(nameOf(group, character)),
			layer: layerFor(group, campaign),
			randomEvent: true,
			ref: group,
			stats: [],
			unplaced: true,
			x: 0,
			y: 0,
		});
	}

	map.prefabs.forEach((prefab, index) => {
		// Props the developers left on a map with a test name are not landmarks.
		if (isNotLiveKey(prefab.name)) {
			return;
		}
		markers.push({
			id: `p${index}`,
			label: prefabLabel(prefab.name),
			layer: "poi",
			stats: [],
			x: prefab.x,
			y: prefab.y,
		});
	});

	// Spawns painted into a wall show on the ground next to it (./onto-ground.ts).
	pinsOnGround(markers, drawnGround(data, map));

	return {
		map: {
			height: map.height,
			legend,
			markers,
			tilePixels,
			width: map.width,
			zones: buildMapZones(data, map),
		},
		spawns,
	};
}
