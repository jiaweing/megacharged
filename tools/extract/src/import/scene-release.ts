import type { EntityKind } from "@mocodb/game-data/kinds";
import {
	isAllowlisted,
	isNotLiveKey,
	isSceneCodeName,
	NOT_LIVE_NAME,
} from "@mocodb/game-data/release";

import type { CsvRow } from "../csv";
import type { Release } from "./entity-factory";
import { kitAccess, LOCKED_KIT } from "./kits";
import { type ExtractedData, num, str, type WorldFile } from "./load";
import {
	MAIN_QUEST_STEP_QUESTS,
	MAIN_QUEST_STEPS,
	MAIN_QUESTS,
} from "./story-quests";

export const BATTLE_SCENES = "csv_logic/battle_scenes";

const TEST_WORLD_TYPE = "Testing";
/** ParagonSeason value the data uses for scenes that are parked for later. */
const PARKED_SEASON = 99;
const SCENE_DIR_PREFIX = /^scene\//;
const JSON_SUFFIX = /\.json$/;
const TUTORIAL = /tutorial/i;
/** The picture the game gives scenes whose own picture is not made yet. */
const PLACEHOLDER_PICTURE = /placeholder/i;

/**
 * Tables whose rows send the player to a scene: the main quest chain and the
 * tutorial. A scene they name is part of the game a player goes through.
 */
const PROGRESSION_TABLES = [
	MAIN_QUESTS,
	MAIN_QUEST_STEPS,
	MAIN_QUEST_STEP_QUESTS,
	"csv_logic/tutorial_steps",
] as const;

export const sceneMapName = (row: CsvRow): string | undefined =>
	str(row.SceneJSON)
		?.replace(SCENE_DIR_PREFIX, "")
		.replace(JSON_SUFFIX, "")
		.toLowerCase();

/** What the rest of the game data says about the scenes of battle_scenes.csv. */
export interface SceneFacts {
	/** Dojos named after battle kits players cannot unlock only (kits.ts). */
	lockedDojos: Set<string>;
	/** Scenes listed by a world file that is disabled or debug only, and by no live one. */
	offWorld: Set<string>;
	/** Scenes named by the main quests or the tutorial steps. */
	progression: Set<string>;
}

/** Scenes that a row of the quest and tutorial tables names in any column. */
function progressionScenes(data: ExtractedData): Set<string> {
	const scenes = new Set(
		data.table(BATTLE_SCENES).entries.map((entry) => entry.name)
	);
	const cells = PROGRESSION_TABLES.flatMap((name) =>
		data
			.optionalTable(name)
			.entries.flatMap((entry) => entry.rows.flatMap(Object.values))
	);
	return new Set(
		cells.filter(
			(cell): cell is string => typeof cell === "string" && scenes.has(cell)
		)
	);
}

export function sceneFacts(
	data: ExtractedData,
	worlds: WorldFile[]
): SceneFacts {
	const live = new Set<string>();
	const off = new Set<string>();
	for (const world of worlds) {
		const target = world.disabled === true || world.debugOnly === true;
		for (const area of world.openAreas ?? []) {
			(target ? off : live).add(area.scene);
		}
	}
	const kits = kitAccess(data);
	return {
		lockedDojos: new Set(
			data
				.table(BATTLE_SCENES)
				.entries.map((entry) => entry.name)
				.filter((name) => kits.dojoLocked(name))
		),
		offWorld: new Set([...off].filter((scene) => !live.has(scene))),
		progression: progressionScenes(data),
	};
}

/** Why the names of a scene say it is not live, if they do. */
function nameBlocker(
	name: string,
	mapName: string,
	english: string | undefined
): string | undefined {
	if (!english) {
		return "no English name";
	}
	if (
		isNotLiveKey(name) ||
		isNotLiveKey(mapName) ||
		NOT_LIVE_NAME.test(english)
	) {
		return "test or prototype name";
	}
	if (isSceneCodeName(english)) {
		return "English name is still the scene code";
	}
}

/**
 * Release rule for scenes: the data's own flags, then what the world files,
 * the main quests and the tutorial say, then the allowlist. A scene the data
 * cannot vouch for stays hidden.
 */
export function sceneRelease(
	data: ExtractedData,
	facts: SceneFacts,
	kind: EntityKind,
	name: string,
	row: CsvRow
): Release {
	const mapName = sceneMapName(row) ?? "";
	const used = facts.progression.has(name);
	const blockers: string[] = [];
	if (row.Disabled === true) {
		blockers.push("Disabled");
	}
	if (str(row.WorldType) === TEST_WORLD_TYPE) {
		blockers.push("WorldType Testing");
	}
	if (num(row.ParagonSeason) === PARKED_SEASON) {
		blockers.push(`ParagonSeason ${PARKED_SEASON}`);
	}
	const named = nameBlocker(name, mapName, data.text(row.TID));
	if (named) {
		blockers.push(named);
	}
	if (facts.lockedDojos.has(name)) {
		blockers.push(`dojo of a weapon: ${LOCKED_KIT}`);
	}
	if (row.isDpsDummyMap === true) {
		blockers.push("isDpsDummyMap");
	}
	if (PLACEHOLDER_PICTURE.test(str(row.IconAsset) ?? "")) {
		blockers.push("placeholder picture");
	}
	if (facts.offWorld.has(name) && !used) {
		blockers.push("only in a disabled or debug world file");
	}
	if ((TUTORIAL.test(name) || TUTORIAL.test(mapName)) && !used) {
		blockers.push("tutorial scene that no quest or tutorial step uses");
	}
	if (blockers.length === 0) {
		return {
			released: true,
			rule: "battle_scenes flags: enabled, has a real English name, no test, prototype, dummy or tutorial marker",
		};
	}
	if (isAllowlisted(kind, name)) {
		return { released: true, rule: "release allowlist" };
	}
	return { released: false, rule: `hidden: ${blockers.join(", ")}` };
}
