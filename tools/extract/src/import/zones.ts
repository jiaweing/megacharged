import type { Stat } from "@mocodb/game-data/entity";
import { TileShape } from "@mocodb/game-data/geometry/outline";
import { polylabel } from "@mocodb/game-data/geometry/polylabel";
import type { Ring } from "@mocodb/game-data/geometry/ring";
import { displayName } from "@mocodb/game-data/text";
import type { MapZone, ZoneRule } from "@mocodb/game-data/zone";

import type { MapPrefab } from "../map-bin";
import type { ExtractedData, ExtractedMap } from "./load";
import { connectedBoxes, type TileBox } from "./zone-boxes";

/**
 * Zones of one map scene: Chaos Fog encounters and safe zones, read from the
 * map scripts with their real shape (tools/extract/README.md, "Map zones").
 */

/** `[x, y, corner]`: half of a tile, see HALF_TILE_QUARTERS. */
type HalfTile = [number, number, number];

/** A Chaos Fog encounter of a map script, as far as the import reads it. */
export interface ScriptEncounter {
	areaDiagonals?: HalfTile[];
	blockedMsg?: string;
	boss?: boolean;
	code?: number;
	encArea?: TileBox[];
	energyCost?: number;
	hiddenUntilUnblocked?: boolean;
	/** Where players wait to start it: boxes of tiles, usually one tile. */
	lobby?: number[][];
	/** The encounter's centre tile, where its pin goes. */
	nexus?: number[];
	spawners?: { zone?: string; x?: number; y?: number }[];
	unblockedBy?: number[];
}

interface ZoneScript {
	encounters?: ScriptEncounter[];
	safeZones?: TileBox[];
}

/** `unblockedBy` type of "clear this Chaos Fog encounter first". */
const AFTER_ENCOUNTER = 2;
/** `unblockedBy` types that wait for a quest step of a character on the map. */
const AFTER_QUEST_STEP = new Set([3, 4]);
const PREFAB_PREFIX = /^pf_/;

const isBox = (value: unknown): value is TileBox =>
	Array.isArray(value) &&
	value.length === 4 &&
	value.every((n) => typeof n === "number");

const isHalfTile = (value: unknown): value is HalfTile =>
	Array.isArray(value) &&
	value.length === 3 &&
	value.every((n) => typeof n === "number");

/** The object scripts of a map (the ones with encounters or safe zones). */
const zoneScripts = (map: ExtractedMap): ZoneScript[] =>
	map.scripts.filter(
		(script): script is ZoneScript =>
			typeof script === "object" && script !== null && !Array.isArray(script)
	);

/** Every Chaos Fog encounter of a map, in script order. */
export const encountersOf = (map: ExtractedMap): ScriptEncounter[] =>
	zoneScripts(map).flatMap((script) =>
		Array.isArray(script.encounters) ? script.encounters : []
	);

/** Name of a map prop as people read it: pf_quest_luna is "Quest luna". */
export const prefabLabel = (name: string): string =>
	displayName(name.replace(PREFAB_PREFIX, "").replaceAll("_", " "));

/** Id of the Chaos Fog zone of an encounter, shared with its pin's "e" id. */
export const fogZoneId = (encounter: ScriptEncounter, index: number): string =>
	`fog${encounter.code ?? index}`;

function ruleOf(
	data: ExtractedData,
	encounter: ScriptEncounter,
	codes: Map<number, string>,
	prefabs: MapPrefab[]
): ZoneRule | undefined {
	const [type, code, step] = encounter.unblockedBy ?? [];
	if (
		typeof type !== "number" ||
		typeof code !== "number" ||
		typeof step !== "number"
	) {
		return;
	}
	const rule: ZoneRule = { unblockedBy: [type, code, step] };
	if (type === AFTER_ENCOUNTER && codes.has(code)) {
		rule.afterZone = codes.get(code);
	}
	if (AFTER_QUEST_STEP.has(type)) {
		const prefab = prefabs.find((item) => item.code === code);
		rule.quest = {
			code,
			name: prefab ? prefabLabel(prefab.name) : undefined,
			step,
		};
	}
	if (encounter.blockedMsg) {
		// Most are TIDs; a few scripts carry the English words themselves.
		rule.message = displayName(
			data.text(encounter.blockedMsg) ?? encounter.blockedMsg
		);
	}
	if (encounter.hiddenUntilUnblocked) {
		rule.hidden = true;
	}
	return rule;
}

/** A zone from its outline, or undefined when the shape has no inside. */
function zoneOf(
	shape: TileShape,
	fields: Omit<MapZone, "center" | "rings" | "tiles">
): MapZone | undefined {
	const rings: Ring[] = shape.outline();
	const center = polylabel(rings);
	if (!center) {
		return;
	}
	return {
		...fields,
		center: {
			x: Math.round(center.x * 100) / 100,
			y: Math.round(center.y * 100) / 100,
		},
		rings,
		tiles: shape.area,
	};
}

function fogZones(
	data: ExtractedData,
	map: ExtractedMap,
	encounters: ScriptEncounter[]
): MapZone[] {
	const nameKey = "TID_MSL_ENCOUNTER_BANNER_NAME";
	const fogLabel = displayName(data.text(nameKey) ?? "");
	const codes = new Map(
		encounters.flatMap((encounter, index) =>
			typeof encounter.code === "number"
				? [[encounter.code, fogZoneId(encounter, index)] as const]
				: []
		)
	);
	return encounters.flatMap((encounter, index) => {
		const shape = new TileShape();
		for (const box of (encounter.encArea ?? []).filter(isBox)) {
			shape.addBox(...box);
		}
		for (const [x, y, corner] of (encounter.areaDiagonals ?? []).filter(
			isHalfTile
		)) {
			shape.addHalfTile(x, y, corner);
		}
		const stats: Stat[] = [];
		if (typeof encounter.energyCost === "number") {
			stats.push({
				label: "Energy cost",
				source: "map script.encounters.energyCost",
				value: encounter.energyCost,
			});
		}
		stats.push({
			label: "Spawners",
			source: "map script.encounters.spawners",
			value: encounter.spawners?.length ?? 0,
		});
		if (encounter.boss === true) {
			stats.push({
				label: "Boss fight",
				source: "map script.encounters.boss",
				value: true,
			});
		}
		const zone = zoneOf(shape, {
			id: fogZoneId(encounter, index),
			kind: "chaosFog",
			label: `${fogLabel} ${encounter.code ?? index + 1}`.trim(),
			nameKey,
			rule: ruleOf(data, encounter, codes, map.prefabs),
			source: "map script.encounters.encArea, areaDiagonals",
			stats,
		});
		return zone ? [zone] : [];
	});
}

/** Each connected piece of a script's safe zone boxes is one zone. */
function safeZones(boxes: TileBox[], from: number): MapZone[] {
	return connectedBoxes(boxes).flatMap((piece, index) => {
		const shape = new TileShape();
		for (const box of piece) {
			shape.addBox(...box);
		}
		const zone = zoneOf(shape, {
			id: `safe${from + index}`,
			kind: "safeZone",
			label: "Safe zone",
			source: "map script.safeZones",
			stats: [],
		});
		return zone ? [zone] : [];
	});
}

/** Every zone of one map, in script order. */
export function buildMapZones(
	data: ExtractedData,
	map: ExtractedMap
): MapZone[] {
	const zones: MapZone[] = [];
	for (const script of zoneScripts(map)) {
		zones.push(...fogZones(data, map, script.encounters ?? []));
		const safe = (script.safeZones ?? []).filter(isBox);
		const from = zones.filter((zone) => zone.kind === "safeZone").length;
		zones.push(...safeZones(safe, from));
	}
	return zones;
}
