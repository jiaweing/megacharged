import type { EntityKind } from "../kinds";
import {
	amount,
	asText,
	hunterLevel,
	hunters,
	seconds,
	timeLimit,
} from "./format";
import { dropped, kept, type StatRule } from "./rule";
import { above, isText, notSentinel } from "./shows";

const PLACES: readonly EntityKind[] = ["area", "rift"];
const RIFTS: readonly EntityKind[] = ["rift"];
/** XpLevelReg 1 asks nothing of a hunter: every hunter is level 1 or more. */
const NO_LEVEL_NEEDED = 1;

/** battle_scenes.csv columns of areas and rifts (tools/extract/src/import/areas.ts). */
export const SCENE_RULES: StatRule[] = [
	kept("battle_scenes.TimeInSeconds", RIFTS, {
		format: timeLimit,
		hint: "How long the hunters have to finish the rift.",
		label: "Time limit",
		reason:
			'Matches the minutes in the rift names ("Dead End (3 min)" has 180) and the game\'s "within the time limit" texts; 30 s to 60 min across 497 rifts.',
		sortLabel: "Longest time limit",
		unit: "minutes or seconds",
	}),
	kept("battle_scenes.oneButtonDifficulty", RIFTS, {
		format: asText,
		label: "Difficulty",
		reason:
			"The game's difficulty step of the rift; values 1 to 5 are the game's own names TID_OBD_DIFFICULTY_1 to 5 (Easy, Normal, Hard, Nightmare, Nightmare+). -1 (5 rifts) has no name and is not shown.",
		shows: isText,
		unit: "game difficulty name",
		valueTid: (value) => `TID_OBD_DIFFICULTY_${value}`,
	}),
	kept("battle_scenes.PlayerCount", PLACES, {
		format: hunters,
		hint: "How many hunters can play one match together.",
		label: "Hunters per match",
		reason:
			"Most hunters in one match: 1 on solo dojos and solo intro rifts, 3 to 10 on group rifts, 8 to 15 on open areas.",
		sortLabel: "Most hunters",
		unit: "hunters",
	}),
	kept("battle_scenes.RespawnSeconds", PLACES, {
		format: seconds,
		hint: "How long a knocked out hunter waits to get back in.",
		label: "Respawn time",
		reason:
			'The wait the game counts down in "Respawning in" (TID_DUNGEON_RESPAWNING); 10 or 15 s on rifts, 1 to 15 s on areas.',
		unit: "seconds",
	}),
	kept("battle_scenes.GearScore", RIFTS, {
		format: amount,
		hint: "The gear power the game recommends before you go in.",
		label: "Recommended gear power",
		reason:
			'The game shows it as "RECOMMENDED: <NUM>" (TID_MAPINFO_RECOMMENDED_GEAR_SCORE) next to "GEAR POWER" (TID_GEAR_SCORE); 700 on the 10 rifts that set it.',
		unit: "gear power",
	}),
	kept("battle_scenes.XpLevelReg", RIFTS, {
		format: hunterLevel,
		label: "Hunter level needed",
		reason:
			'The game\'s "HUNTER LEVEL <LEVEL> REQUIRED" (TID_MAPS_POPUP_XP_LEVEL_REQ). Every row that sets it says 1, which asks nothing, so no record shows it today.',
		shows: above(NO_LEVEL_NEEDED),
		unit: "hunter level",
	}),
	dropped(
		"battle_scenes.EstimatedXpLevelReg",
		RIFTS,
		"The designers' estimate of the level, not a rule the game shows; equal to XpLevelReg on all 30 rows that set it."
	),
	dropped(
		"battle_scenes.MonsterDifficulty",
		PLACES,
		"Empty on all 983 battle_scenes rows, so there is nothing to show."
	),
	dropped(
		"battle_scenes.ParagonSeason",
		PLACES,
		"Groups scenes by Elite Hunter season for the game's own bookkeeping (values 1, 2, 3, 99 and -1); nothing a player can act on, and 99 and -1 have no meaning we can confirm."
	),
	dropped(
		"battle_scenes.GameMode",
		RIFTS,
		"Internal mode codes (Defense, DefendAllFriendlies, ScavengerHunt, Pollution); the game names its modes with other texts that this column does not point to."
	),
	kept("battle_scenes.WorldType", PLACES, {
		format: asText,
		fromData: true,
		label: "World",
		reason:
			"The world the place belongs to; each value is a world record. Shown as the place's world tag from its data, not stored as a stat.",
		unit: "world name",
	}),
];

/** zones.csv columns on the spawn markers of a map (tools/extract/src/import/markers.ts). */
export const ZONE_RULES: StatRule[] = [
	kept("zones.NPCSpawnFrequencySec", PLACES, {
		format: seconds,
		hint: "Time between spawns at this spot.",
		label: "Spawns every",
		reason:
			"Seconds between spawns of a zone, 1 to 90 on most zones; 999 and 9999 (204 rows) mark zones that do not come back on a timer and are not shown. Real values reach 700 and are never all nines.",
		shows: notSentinel,
		unit: "seconds",
	}),
	dropped(
		"zones.Level",
		PLACES,
		"1 on almost every open area zone and 10 on most rift zones; what it changes in a fight cannot be confirmed from the data."
	),
	dropped(
		"zones.SpawnFrequencyOffsetSeconds",
		PLACES,
		"Spawn timing offset on 12 maps; a tuning value."
	),
	dropped(
		"zones.MinimumBlockedSeconds",
		PLACES,
		"Spawn blocking timer with sentinels (-1, 999, 9999); a tuning value."
	),
	dropped(
		"zones.NPCCountPercent",
		PLACES,
		"Values from 1 to 10000; a tuning value with no unit a player can read."
	),
	dropped(
		"zones.SpawnChancePercent",
		PLACES,
		"Values of 200 and 10000 show it is not a plain chance; meaning cannot be confirmed."
	),
	dropped(
		"zones.EliteChance",
		PLACES,
		"Values from 20 to 1000 with no unit the game states; a tuning value."
	),
	dropped(
		"zones.MegaEliteChance",
		PLACES,
		"Values from 1 to 25 with no unit the game states; a tuning value."
	),
	dropped(
		"zones.IsAmbush",
		PLACES,
		"A spawn behaviour flag; the game never names it for monsters, so a player cannot tell what it means."
	),
	dropped(
		"zones.PatrolChance",
		PLACES,
		"Values from 200 to 1000; a movement tuning value."
	),
	dropped(
		"zones.NPCWeight",
		PLACES,
		"Weight of one creature among the rows of a zone that spawns more than one (1 for each of Juggler, Smasher and Heavy Boomer in Overgrown Ruins); how the game rolls it is not confirmed, so no chance is shown."
	),
	kept("map shared spot", PLACES, {
		format: asText,
		hint: "The game data lists these for the same spawn zone.",
		label: "Shares this spot with",
		reason:
			"The other creatures of the same zones.csv entry: a zone with several rows spawns one of them at its spot.",
		unit: "creature names",
	}),
	dropped(
		"map script.encounters.code",
		PLACES,
		"The Chaos Fog encounter's internal number; the marker name already carries it."
	),
	dropped(
		"map script.encounters.spawners",
		PLACES,
		"Count of spawn points inside a Chaos Fog encounter (1 to 196); an internal layout number."
	),
	dropped(
		"map script.encounters.energyCost",
		PLACES,
		"No game text names this cost for Chaos Fog, so its meaning cannot be confirmed."
	),
];
