import type { EntityKind } from "./kinds";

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
	/**
	 * Set when the map has no real place for this spawn: the zone is painted
	 * only as a key swatch far off the ground (see tools/extract README, "Map
	 * markers"). List it with the area, draw no pin; x and y are the swatch.
	 */
	unplaced?: true;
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
	/** The game's word for a campaign (TID_PORTAL_WORLD_TYPE_CAMPAIGN): "Campaign". */
	kindLabel: string;
	links: { from: EntityRef; to: EntityRef }[];
	/** The game's campaign id (worlds json campaignId): 1 for the first. For sorting and "Campaign N". */
	number: number;
}

export interface SpawnSite {
	area: EntityRef;
	encounter: boolean;
	/** Painted places of the zone on the map; 0 when it has only an unplaced marker. */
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

export interface QuestStep {
	objectives: string[];
	reward?: string;
	text: string;
}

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
	| CampaignData
	| CreatureData
	| GearData
	| QuestlineData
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
	 * "1 min, Tier 3", an area's "Dragonling World Campaign" (its campaign's
	 * name). Show it next to the name.
	 */
	variant?: string;
}
