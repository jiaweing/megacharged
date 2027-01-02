import type { StillArt } from "./art";
import type { DailyJobBag } from "./daily-jobs";
import type { Point, Ring } from "./geometry/ring";
import type { EntityKind } from "./kinds";
import type { QuestlineDetails } from "./questline";
import type { StoryQuestData } from "./story-quest";
import type { Target } from "./targets";
import type { MapZone } from "./zone";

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
	/**
	 * Still of its 3D model, when it has one: lists of the records it names
	 * (who lives in an area) show it in place of the 2D icon.
	 */
	still?: StillArt;
	/** Tells apart records with the same name, for example "Tier 2". */
	variant?: string;
};

export const MARKER_LAYERS = [
	"monster",
	"boss",
	"campaignBoss",
	"chaosFog",
	"event",
	"friendly",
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
	/**
	 * Real outline of the painted spawn area in tiles (outer rings and holes,
	 * even-odd), traced from the map's tile grid by the extract. Absent for
	 * spots without an area and in data extracted before outlines existed.
	 */
	outline?: Ring[];
	/**
	 * A random map event of the scene (battle_scenes.RandomEvent1 to
	 * RandomEvent6 with a chance above 0, such as Chaos Smasher in Overgrown
	 * Ruins): it has no fixed spot, so it is also `unplaced`, at 0, 0.
	 */
	randomEvent?: true;
	ref?: EntityRef;
	/**
	 * Set on each marker of a spawn zone that can spawn more than one creature
	 * (several zones.csv rows): the id of the spot they share. The markers sit
	 * on the same place and count as one spot.
	 */
	spot?: string;
	stats: Stat[];
	/**
	 * Set when the map has no real place for this spawn: the zone is painted
	 * only as a key swatch far off the ground (see tools/extract README, "Map
	 * markers"), or it is a random event. List it with the area, draw no pin;
	 * x and y are the swatch.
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
	/** Areas with a real shape: Chaos Fog encounters, safe zones and quest regions (zone.ts). */
	zones?: MapZone[];
}

export interface AreaData {
	campaign?: EntityRef;
	/**
	 * Pools of daily jobs the area's quest givers offer (daily-jobs.ts). In
	 * 14.4.0 only campaign 1 areas have them; absent when the map has none.
	 */
	dailyJobs?: DailyJobBag[];
	gameMode?: string;
	/** The places of the area the bestiary has a page for: landmark records (landmarks.ts). */
	landmarks?: EntityRef[];
	map?: AreaMap;
	scene: string;
	sceneType: string;
	/**
	 * Score and time goals of a run in this scene (targets.ts). In 14.4.0
	 * only rifts and dojos have them; absent when the data sets none.
	 */
	targets?: Target[];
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
	 * has one (a character that no map spawns, or of a kind the site keeps
	 * no records of, has none). The API drops the whole link when that record
	 * is not released.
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

/**
 * Placement of one area on its campaign's layout, in tiles, in the same axes as
 * an area map: x counts right, y counts DOWN. `worldX, worldY` is the area's
 * TOP left corner and `width, height` its own map size, so a marker at `x, y`
 * of the area map sits at `worldX + x, worldY + y` on the campaign map (scale
 * 1). Values can be negative; take the smallest corner as the origin. The
 * import derives this from the worlds json, which counts y upwards from each
 * area's bottom left corner (tools/extract/README.md, "Campaign layout").
 */
export interface CampaignAreaPlacement {
	area: EntityRef;
	/** The game's number of the area in its campaign (worlds json `openAreas[].code`). */
	code: number;
	/**
	 * The area's walkable ground, traced from its map's tile grid (the extract's
	 * layout image), in tiles of the area map; unset when the map has no image.
	 */
	ground?: CampaignAreaGround;
	/** The area map's height in tiles. */
	height: number;
	/**
	 * Where the game writes the area's name on its campaign map, in tiles of the
	 * area map: the middle of the area plus `nameOffsetX, nameOffsetY` of the
	 * worlds json, whose y counts up. It sits beside the area, not on it.
	 */
	nameSpot?: Point;
	/** Its place in the story; unset when the map scripts do not travel to it. */
	story?: CampaignAreaStory;
	/** The area map's width in tiles. */
	width: number;
	/** Left edge of the area on the campaign map, in tiles. */
	worldX: number;
	/** Top edge of the area on the campaign map, in tiles, y counting down. */
	worldY: number;
}

/** The ground of a campaign area: its outline, and the inside point furthest from the edge. */
export interface CampaignAreaGround {
	/** Inside point furthest from the edge (geometry/polylabel.ts), in tiles. */
	label: Point;
	/** Outer rings and holes in tiles, even-odd. */
	rings: Ring[];
	/** Distance from `label` to the nearest edge, in tiles. */
	room: number;
	/** Ground tiles. */
	tiles: number;
}

/**
 * Role of an area in its campaign's story, from the map scripts' main quest
 * steps (`mainQuestSteps[][].travelToArea`): the story starts in the area no
 * step travels to and ends in the one whose steps travel nowhere ("final").
 * "between" is a part map (a code with a letter, such as c01_m02b) that the
 * story passes through from one numbered map to the next; the rest are "main".
 */
export type CampaignAreaRole = "between" | "final" | "main";

export interface CampaignAreaStory {
	/** 1 for the area the story starts in, then in travel order. */
	order: number;
	role: CampaignAreaRole;
}

/** A link of the campaign's teleport networks, with its closest gate pair when both maps have gates. */
export interface CampaignLink {
	from: EntityRef;
	/** The gate at each end, in tiles of its own area map: [from, to]. */
	gates?: [Point, Point];
	to: EntityRef;
}

export interface CampaignData {
	areas: CampaignAreaPlacement[];
	code: number;
	/** The game's word for a campaign (TID_PORTAL_WORLD_TYPE_CAMPAIGN): "Campaign". */
	kindLabel: string;
	links: CampaignLink[];
	/** The game's campaign id (worlds json campaignId): 1 for the first. For sorting and "Campaign N". */
	number: number;
}

export interface SpawnSite {
	area: EntityRef;
	encounter: boolean;
	/** Painted places of the zone on the map; 0 when it has only an unplaced marker. */
	placements: number;
	/**
	 * The scene rolls it as a random map event (battle_scenes.RandomEvent1
	 * to RandomEvent6, such as "SO MANY SNIFFERS!" in Mean Streets): no zone
	 * places it, so `zone` is empty and `placements` 0.
	 */
	randomEvent?: true;
	zone: string;
}

export interface CharacterVariant {
	character: string;
	characterType: string;
	stats: Stat[];
}

export interface CreatureData {
	/**
	 * Materials its characters drop (characters.LootProfile, loot_profiles
	 * Resources): material records, in loot profile order. Absent when it
	 * drops none.
	 */
	drops?: EntityRef[];
	/** The name the game's bestiary gives its species, such as "boomis materna". */
	scientificName?: string;
	spawns: SpawnSite[];
	variants: CharacterVariant[];
}

/**
 * A material: a resources.csv item of type Resource that monsters, bosses or
 * friendlies drop and daily jobs ask for (a Plump Spirit drops the Soldier
 * Mask). Currencies such as coins are not materials.
 */
export interface MaterialData {
	/** Released and hidden creature records whose characters drop it, by name. */
	droppedBy: EntityRef[];
}

export interface GearData {
	/** Of a weapon: the Chaos Energy it costs to build (its kit's level 1 row of battle_kit_levels). */
	buildCost?: number;
	gearType: string;
	/** A weapon's golden skins (weaponSkin records), its own look's first. */
	goldenSkins?: EntityRef[];
	levels: Stat[][];
	/** A weapon's mutations (mutation records), by the weapon level they need. */
	mutations?: EntityRef[];
	skill?: string;
	/** A weapon's skins (weaponSkin records). */
	skins?: EntityRef[];
	/** Of a weapon: the Weaponsmith level that unlocks it; absent for the starting weapon. */
	unlockLevel?: number;
}

/**
 * A weapon skin, or the golden variant of one (`golden`), from the game's
 * cosmetics (tools/extract src/import/weapon-skins.ts).
 */
export interface WeaponSkinData {
	/** Of a golden variant: the skin it is the golden copy of (none for a weapon's own look). */
	base?: EntityRef;
	/** The skin collection it belongs to, such as "Akira". */
	collection?: string;
	golden?: boolean;
	/** Of a skin: its golden variant. */
	goldenVariant?: EntityRef;
	/** Basic, Epic or Legendary. */
	rarity: string;
	/** Where the game gives it out, when its files say (not on golden variants). */
	sources?: CosmeticSource[];
	/** The weapon record it is for, when the site has one. */
	weapon?: EntityRef;
	/** The weapon's name, also when the site has no record of it. */
	weaponName?: string;
}

/**
 * One place the game gives out a cosmetic, as its own files say
 * (tools/extract src/import/cosmetic-sources.ts): a reward of a Weapon
 * Sprint (the game's point collecting events), the reward of a story quest
 * objective, or a starter outfit. The shop's daily stock and its prices come
 * from the game's server, not its files, so a shop item has no source here.
 */
export type CosmeticSource =
	| {
			/** Last day of the sprint in the game files, "YYYY-MM-DD" (UTC). */
			ends?: string;
			/** The sprint's English name, "Medicine Ball Sprint". */
			name: string;
			/**
			 * Of a premium reward: the price of the sprint's Premium Style Pass
			 * in US cents (pricepoints and billing_packages).
			 */
			passUsCents?: number;
			/** The reward's number on its track, from 1, as the game counts ("reward #3"). */
			reward: number;
			/** First day of the sprint in the game files, "YYYY-MM-DD" (UTC). */
			starts?: string;
			/** The free track, or the premium track the Premium Style Pass opens. */
			track: "free" | "premium";
			type: "sprint";
	  }
	| {
			/** The story quest record, when it is released. */
			quest?: EntityRef;
			type: "storyQuest";
	  }
	| { type: "starter" };

/**
 * An outfit or a ride, from the game's cosmetics
 * (tools/extract src/import/cosmetic-items.ts), or an emote or a player title
 * (cosmetic-extras.ts).
 */
export interface CosmeticData {
	/** The cosmetic set it belongs to, such as "Bubble Rush". */
	collection?: string;
	/** Of a player title: the colour the game writes it in, "#d3d3d3". */
	color?: string;
	/** Of an emote: what it is in the game's words, Emote, Gesture, Text or Spray. */
	emoteType?: string;
	/** Basic, Epic or Legendary. */
	rarity: string;
	/** Where the game gives it out, when its files say. */
	sources?: CosmeticSource[];
}

/**
 * A mutation: a stronger form of one part of a weapon, its attack or a skill
 * (tools/extract src/import/mutations.ts). Each also takes a core of its own.
 */
export interface MutationData {
	/** The Chaos Energy it costs. */
	chaosEnergy?: number;
	/** The weapon level it needs. */
	level?: number;
	/** English name of the attack or skill it changes. */
	sourceName?: string;
	/** The weapon record it is for. */
	weapon?: EntityRef;
	/** The weapon's name, also when the site has no record of it. */
	weaponName?: string;
}

/**
 * A landmark: a place of an area the game's bestiary has a page for
 * (tools/extract src/import/landmarks.ts). The game's files do not say where
 * on the map it stands.
 */
export interface LandmarkData {
	area?: EntityRef;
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
	/** Materials its character drops, as on CreatureData. */
	drops?: EntityRef[];
	spawns: SpawnSite[];
}

export type EntityData =
	| AreaData
	| RiftData
	| CampaignData
	| CreatureData
	| GearData
	| WeaponSkinData
	| CosmeticData
	| MutationData
	| LandmarkData
	| QuestlineData
	| QuestlineDetails
	| StoryQuestData
	| EventData
	| MaterialData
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
