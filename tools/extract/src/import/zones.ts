import type { Stat } from "@mocodb/game-data/entity";
import { displayName, sentenceText } from "@mocodb/game-data/text";
import type { MapZone, ZoneRule } from "@mocodb/game-data/zone";

import type { MapPrefab } from "../map-bin";
import type { ExtractedData, ExtractedMap } from "./load";
import { QuestText } from "./quest-text";
import { connectedBoxes } from "./zone-boxes";
import { questAreaZones } from "./zone-quest";
import {
	type HalfTile,
	isBox,
	type TileBox,
	tileShape,
	zoneFromTiles,
} from "./zone-shape";

/**
 * Zones of one map scene with their real shape: Chaos Fog encounters, the
 * safe areas around mo.co stations and quest regions, read from the map
 * scripts (tools/extract/README.md, "Map zones").
 */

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
const QUEST_PREFAB_PREFIX = /^pf_(quest_)?/;
/** The name slot of a blocked message, in either case after sentenceText. */
const NPC_NAME = /<npcname>/i;
/** The game's name of an encounter on its map ("Chaos Fog"). */
const FOG_NAME_KEY = "TID_BATTLE_MAP_ENCOUNTERS";
/** What the game shows when a player walks into a mo.co station's safe area. */
const SAFE_NAME_KEY = "TID_STATION_ENTERING";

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

/** A quest character without an English name, by its prop: pf_quest_spirit is "Spirit". */
const characterLabel = (name: string): string => {
	const words = name.replace(QUEST_PREFAB_PREFIX, "").replaceAll("_", " ");
	return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Pin id of a Chaos Fog encounter ("e" and its code), shared by its zone. */
export const fogMarkerId = (
	encounter: ScriptEncounter,
	index: number
): string => `e${encounter.code ?? index}`;

/** Zone id of a Chaos Fog encounter. */
const fogZoneId = (encounter: ScriptEncounter, index: number): string =>
	`fog${encounter.code ?? index}`;

/** "Chaos Fog 3": the game's name and the encounter's code, as on its pin. */
export const fogLabel = (
	data: ExtractedData,
	encounter: ScriptEncounter,
	index: number
): string =>
	`${displayName(data.text(FOG_NAME_KEY) ?? "")} ${encounter.code ?? index + 1}`.trim();

interface FogContext {
	codes: Map<number, string>;
	data: ExtractedData;
	prefabs: MapPrefab[];
	text: QuestText;
}

function ruleOf(
	ctx: FogContext,
	encounter: ScriptEncounter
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
	if (type === AFTER_ENCOUNTER && ctx.codes.has(code)) {
		rule.afterZone = ctx.codes.get(code);
	}
	let npc: string | undefined;
	if (AFTER_QUEST_STEP.has(type)) {
		const prefab = ctx.prefabs.find((item) => item.code === code);
		npc = prefab
			? (ctx.text.npcName(prefab.name) ?? characterLabel(prefab.name))
			: undefined;
		rule.quest = { code, name: npc, step };
	}
	if (encounter.blockedMsg) {
		// Most are TIDs; a few scripts carry the English words themselves.
		const words = ctx.data.text(encounter.blockedMsg) ?? encounter.blockedMsg;
		rule.message = sentenceText(words).replace(
			NPC_NAME,
			npc ?? "the quest character"
		);
	}
	if (encounter.hiddenUntilUnblocked) {
		rule.hidden = true;
	}
	return rule;
}

function fogStats(encounter: ScriptEncounter): Stat[] {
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
	return stats;
}

function fogZones(
	data: ExtractedData,
	map: ExtractedMap,
	encounters: ScriptEncounter[]
): MapZone[] {
	const ctx: FogContext = {
		codes: new Map(
			encounters.flatMap((encounter, index) =>
				typeof encounter.code === "number"
					? [[encounter.code, fogZoneId(encounter, index)] as const]
					: []
			)
		),
		data,
		prefabs: map.prefabs,
		text: new QuestText(data),
	};
	return encounters.flatMap((encounter, index) => {
		const zone = zoneFromTiles(
			tileShape(encounter.encArea ?? [], encounter.areaDiagonals ?? []),
			{
				id: fogZoneId(encounter, index),
				kind: "chaosFog",
				label: fogLabel(data, encounter, index),
				marker: fogMarkerId(encounter, index),
				nameKey: FOG_NAME_KEY,
				rule: ruleOf(ctx, encounter),
				source: "map script.encounters.encArea, areaDiagonals",
				stats: fogStats(encounter),
			}
		);
		return zone ? [zone] : [];
	});
}

/** Each connected piece of a script's safe area boxes is one zone. */
function safeZones(
	data: ExtractedData,
	boxes: TileBox[],
	from: number
): MapZone[] {
	const label = displayName(data.text(SAFE_NAME_KEY) ?? "");
	return connectedBoxes(boxes).flatMap((piece, index) => {
		const zone = zoneFromTiles(tileShape(piece), {
			id: `safe${from + index}`,
			kind: "safeZone",
			label,
			nameKey: SAFE_NAME_KEY,
			source: "map script.safeZones",
			stats: [],
		});
		return zone ? [zone] : [];
	});
}

/** Every zone of one map: encounters and safe areas in script order, then quest regions. */
export function buildMapZones(
	data: ExtractedData,
	map: ExtractedMap
): MapZone[] {
	const zones: MapZone[] = [];
	for (const script of zoneScripts(map)) {
		zones.push(...fogZones(data, map, script.encounters ?? []));
		const safe = (script.safeZones ?? []).filter(isBox);
		const from = zones.filter((zone) => zone.kind === "safeZone").length;
		zones.push(...safeZones(data, safe, from));
	}
	zones.push(...questAreaZones(data, map));
	return zones;
}
