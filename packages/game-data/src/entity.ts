import type { EntityKind } from "./kinds";
import type { QuestlineDetails } from "./questline";
import type { StoryQuestData } from "./story-quest";

/** One labelled number or value, always copied from a named column of the game data. */
export interface Stat {
	label: string;
	/** Source table and column, for example "characters.Health". */
	source: string;
	value: number | string | boolean;
}

export interface EntityRef {
	key: string;
	kind: EntityKind;
}

/** A reference resolved by the API to a released entity. */
export type ResolvedRef = EntityRef & {
	/** 256 px icon (swap `/256.webp` for `/96.webp`), when the game has one. */
	iconUrl?: string;
	name: string;
	slug: string;
	/** Tells apart records with the same name, for example "Tier 2". */
	variant?: string;
};

export const MARKER_LAYERS = [
	"monster",
	"boss",
	"campaignBoss",
	"chaosFog",
	"event",
	"poi",
] as const;
export type MarkerLayer = (typeof MARKER_LAYERS)[number];

export interface MapMarker {
	/** Painted spawn area in tiles, when the zone covers more than one tile. */
	bounds?: {
		minX: number;
		minY: number;
		maxX: number;
		maxY: number;
		tiles: number;
	};
	/** Stable within the area, used for deep links (`?marker=<id>`). */
	id: string;
	label: string;
	layer: MarkerLayer;
	ref?: EntityRef;
	stats: Stat[];
	/** Position in tiles from the top left corner of the area. */
	x: number;
	y: number;
	/** Spawn zone name from zones.csv, when the marker is a spawn. */
	zone?: string;
}

export interface AreaMap {
	height: number;
	/** Layer names taken from the game's map legend texts. */
	legend: Record<MarkerLayer, string>;
	markers: MapMarker[];
	/** Pixels per tile in the layout image. */
	tilePixels: number;
	width: number;
}

export interface AreaData {
	campaign?: EntityRef;
	gameMode?: string;
	map?: AreaMap;
	scene: string;
	sceneType: string;
	worldType?: string;
}

/** Enemy changes for one enemy size, in percent, copied from battle_scenes.csv. */
export interface EnemyModifier {
	/** `<Size>EnemyDamageAndHealingIncreasePercent`. */
	damageAndHealingIncreasePercent?: number;
	/** `<Size>EnemyHealthIncreasePercent`. */
	healthIncreasePercent?: number;
	/** `<Size>EnemySpeedBoostPercent`. */
	speedBoostPercent?: number;
}

/** Enemy changes by size: Small, Large and Boss columns of battle_scenes.csv. */
export interface EnemyModifiers {
	boss: EnemyModifier;
	large: EnemyModifier;
	small: EnemyModifier;
}

/** A characters.csv row named by another table, with its English name and record. */
export interface CharacterLink {
	/** The characters.csv row. */
	character: string;
	/** English name of the character (its EventTID, else its TID). */
	name?: string;
	/**
	 * The monster, boss or event record of the character, when the import
	 * has one (a character that no map spawns has none). The API drops the
	 * whole link when that record is not released.
	 */
	ref?: EntityRef;
}

/** One of the RandomEvent1 to RandomEvent6 columns of a scene. */
export interface RandomEvent extends CharacterLink {
	/**
	 * `RandomEvent<N>Chance` as the data stores it. The data does not state
	 * the unit; the 14.4.0 values are 500, 1000 and 2500.
	 */
	chance?: number;
}

/**
 * What battle_scenes.csv says about a rift or dojo. Field names follow the
 * game's column names; a field is absent when the row leaves the cell empty.
 * Rewards are not here: no table links a loot profile to a scene.
 */
export interface RiftDetails {
	/** Bosses that the scene's map spawns (the API keeps released ones). */
	bosses: EntityRef[];
	/** `DungeonSet`, number of the rift or dojo set the scene belongs to. */
	dungeonSet?: number;
	/** `DungeonWinCondition`, for example KillAllMonsters or Objective. */
	dungeonWinCondition?: string;
	enemyModifiers: EnemyModifiers;
	/** `EstimatedXpLevelReg`. */
	estimatedXpLevelReg?: number;
	/** `GearScore`. */
	gearScore?: number;
	/** Monsters that the scene's map spawns (the API keeps released ones). */
	monsters: EntityRef[];
	/** `oneButtonDifficulty`, difficulty tier, 1 to 5 in 14.4.0 (some rows hold -1). */
	oneButtonDifficulty?: number;
	/** `oneButtonRarity`. */
	oneButtonRarity?: number;
	/** `oneButtonRarityTier`. */
	oneButtonRarityTier?: number;
	/** `ParagonSeason`, season number (99 marks parked scenes, which stay hidden). */
	paragonSeason?: number;
	/** `PlayerCount`, most players in one run. */
	playerCount?: number;
	/** `RandomEventLevel`. */
	randomEventLevel?: number;
	randomEvents: RandomEvent[];
	/** `TimeInSeconds`, time limit of one run. */
	timeInSeconds?: number;
	/** `VisibleOnlyInMatchingSeason`. */
	visibleOnlyInMatchingSeason?: boolean;
	/** `XpLevelReg`. */
	xpLevelReg?: number;
}

/** Data of a rift or dojo: its scene and map like an area, plus its battle details. */
export type RiftData = AreaData & RiftDetails;

export interface CampaignAreaPlacement {
	area: EntityRef;
	code: number;
	height: number;
	width: number;
	/** Placement of the area on the campaign layout, in tiles. */
	worldX: number;
	worldY: number;
}

export interface CampaignData {
	areas: CampaignAreaPlacement[];
	code: number;
	links: { from: EntityRef; to: EntityRef }[];
}

export interface SpawnSite {
	area: EntityRef;
	encounter: boolean;
	placements: number;
	zone: string;
}

export interface CharacterVariant {
	character: string;
	characterType: string;
	stats: Stat[];
}

export interface CreatureData {
	spawns: SpawnSite[];
	variants: CharacterVariant[];
}

export interface GearData {
	gearType: string;
	levels: Stat[][];
	skill?: string;
}

/** A step in the plain form of a questline (GET /api/entities/questline). */
export interface QuestStep {
	objectives: string[];
	reward?: string;
	text: string;
}

/**
 * Plain form of a questline as GET /api/entities/questline gives it. The
 * record stores QuestlineDetails (questline.ts); this form is built from it.
 */
export interface QuestlineData {
	area?: EntityRef;
	steps: QuestStep[];
}

export interface EventData {
	character: string;
	spawns: SpawnSite[];
}

export type EntityData =
	| AreaData
	| RiftData
	| CampaignData
	| CreatureData
	| GearData
	| QuestlineData
	| QuestlineDetails
	| StoryQuestData
	| EventData
	| { areas: EntityRef[] };

export interface GameEntity {
	/** Hash of the visible content, used by the patch diff. */
	contentHash: string;
	data: EntityData;
	description?: string;
	descriptionKey?: string;
	firstSeenVersion: string;
	gameVersion: string;
	/** Stable key taken from the game data (row name, TID or scene name). */
	key: string;
	kind: EntityKind;
	lastSeenVersion: string;
	name: string;
	nameKey?: string;
	refs: EntityRef[];
	released: boolean;
	/** Which release rule decided `released`. */
	releaseRule: string;
	slug: string;
	stats: Stat[];
	/**
	 * What the game's own flags say apart from the name, set only when another
	 * released record of the kind has the same name: a rift's "Tier 2" or
	 * "1 min, Tier 3", an area's "Campaign 1". Show it next to the name.
	 */
	variant?: string;
}
