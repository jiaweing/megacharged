import type { EntityKind } from "@mocodb/game-data/kinds";

import { CATEGORIES, type Category, type Glyph } from "./model";

/**
 * The one table of marker types. Every pin, zone, legend row and category row
 * of the map takes its picture from here, so the legend cannot drift from the
 * map. A type is one kind of thing on the map (a boss, a fast travel point, a
 * Chaos Fog area); a category is the panel row and filter it belongs to.
 *
 * Signs are the game's own map signs of ui.sc in 14.4.0, as the art API lists
 * them ("glyph-<name>"): battle_map_icon_*, map_icon_* and icon_map_event_*,
 * plus icon_chest. Which sign stands for which type comes from the game's own
 * legend texts (localization/en.json):
 * - TID_MAP_LEGEND_NPC_FAST_TRAVEL_POINT and ..._LOCKED ("UNDISCOVERED FAST
 *   TRAVEL POINT"): teleport_camapign, the campaign's portal sign, and
 *   teleport_locked. Fast travel points only stand on the campaign maps, and
 *   the broken one by the first mo.co station is the Portal Manny asks you to
 *   fix (TID_c01_m01_quest_3_1_Manny_1005_1).
 * - TID_MAP_LEGEND_NPC_TELEPORT ("TELEPORT", the gates of
 *   TID_MSL_TELEPORT_DESTINATION): teleport, and teleport_locked for a gate
 *   that is shut ("That gate is locked").
 * - TID_BATTLE_MAP_STATIONS ("mo.co Stations"), TID_MSL_CAMP_ACTIVATED
 *   ("STATION ACTIVATED"): the camp flag, bonfire_campaign on campaign maps.
 * - TID_BATTLE_MAP_ENCOUNTERS ("Chaos Fog"): the map script's encounters are
 *   the Chaos Fogs, so battle_map_icon_encounter_all is their sign.
 * - TID_MAP_LEGEND_NPC_TALK ("NPC"): battle_map_icon_npc.
 *
 * `needsDrawn`: the game has no sign of its own for the type (its map shows a
 * plain dot, or nothing). `signs` then names the nearest game sign, which the
 * map shows until the design's drawn icon replaces it through the
 * `--marker-sign-drawn` hook (packages/ui map-markers.css).
 */
export interface MarkerTypeDef {
	cat: Category;
	/** How its pins merge when they sit close (CLUSTER_RULES below). */
	cluster: ClusterRule;
	/** The game has no sign for this type; `signs` is the nearest one it has. */
	needsDrawn?: true;
	/** The thing's own game icon (the item it drops) comes before the sign. */
	ownIcon?: true;
	/**
	 * How important the type is on the map, lowest first: its name is placed
	 * before the names of higher ranks, and its pin leads a stack it is in.
	 * The order (why: see the note above MARKER_TYPES) is:
	 * bosses, quests, ways around, timed things, monsters, zone names,
	 * people and sights, chests and other props.
	 */
	rank: number;
	/** Names of the game's map signs, best first. */
	signs: readonly string[];
}

/**
 * How the pins of a type merge with their neighbours while "Group nearby" is
 * on (the one global Group switch of the map panel; off, every pin stands on
 * its own and only real piles keep their cap):
 * - "spawn": the many spawns of a map. Close ones merge into a count bubble
 *   until a tile is `splitTilePx` screen pixels wide (20: about the size of a
 *   pin, so from there each spawn has room).
 * - "point": things a map has a few dozen of (Chaos Fog entries, events,
 *   chests, people and props). In count bubbles only while the map is far
 *   out, a whole area on a phone; they split at 8 px per tile.
 * - "lead": what readers look for (bosses, quests, ways around). Never in a
 *   count bubble. Where its pin would cover other pins at the current zoom,
 *   the most important one stays and carries a "+N" stack of the rest (the
 *   boss icon wall of a busy map becomes one boss with "+N"); zooming in
 *   splits the stack.
 * - "shape": zones, drawn as areas, never merged.
 * Whatever the rule, pins that still cover each other at the closest zoom
 * are a pile: one pin with a "+N" that opens the list of what is there.
 */
export type ClusterMode = "lead" | "point" | "shape" | "spawn";

export interface ClusterRule {
	mode: ClusterMode;
	/** Zoom (screen pixels per tile) from which count bubbles split. */
	splitTilePx: number;
}

export const CLUSTER_RULES = {
	lead: { mode: "lead", splitTilePx: 0 },
	point: { mode: "point", splitTilePx: 8 },
	shape: { mode: "shape", splitTilePx: 0 },
	spawn: { mode: "spawn", splitTilePx: 20 },
} as const satisfies Record<ClusterMode, ClusterRule>;

/**
 * Why this order (`rank` of each type):
 * 10 bosses and campaign bosses: what readers come to the map for; the game
 *    marks them with its boss sign and they are the fewest big things.
 * 20 quest posts and quest people: the campaign's next step (the game's
 *    quest sign, "!").
 * 30 to 36 ways around: fast travel points, mo.co stations, gates and rift
 *    doors, which the game's own map legend lists (FAST TRAVEL POINT,
 *    TELEPORT, mo.co Stations); broken and shut ones after the working ones.
 * 40 events and Chaos Fog entries: timed things to go to.
 * 50 monsters: many spawns, each name repeats across the map.
 * 55 friendlies (spirits, researchers): fewer than monsters, and you go to them.
 * 60 zone names: an area's name can move anywhere inside it, so it gives
 *    way to the pins' names.
 * 70 traders, viewpoints, people and interaction points.
 * 80 chests and other props: many and small.
 * Story map area plates (components/map/story-plates.tsx) are not marker
 * types; their names go before all of these (lib/map/label-items.ts).
 */
export const MARKER_TYPES = {
	boss: {
		cat: "boss",
		cluster: CLUSTER_RULES.lead,
		ownIcon: true,
		rank: 10,
		signs: ["boss"],
	},
	campaignBoss: {
		cat: "campaignBoss",
		cluster: CLUSTER_RULES.lead,
		ownIcon: true,
		rank: 10,
		signs: ["boss"],
	},
	chaosFog: {
		cat: "chaosFog",
		cluster: CLUSTER_RULES.point,
		rank: 42,
		signs: ["encounter-all"],
	},
	chest: {
		cat: "chest",
		cluster: CLUSTER_RULES.point,
		rank: 80,
		signs: ["chest"],
	},
	event: {
		cat: "event",
		cluster: CLUSTER_RULES.point,
		ownIcon: true,
		rank: 40,
		signs: ["event-moco"],
	},
	// Spirits, researchers and other friends: the game draws them in its
	// friendly green (map_dots FRIENDLY) and has no map sign of their own.
	friendly: {
		cat: "friendly",
		cluster: CLUSTER_RULES.point,
		ownIcon: true,
		rank: 55,
		signs: ["npc"],
	},
	fastTravel: {
		cat: "travel",
		cluster: CLUSTER_RULES.lead,
		rank: 30,
		signs: ["teleport-camapign", "teleport"],
	},
	fastTravelLocked: {
		cat: "travel",
		cluster: CLUSTER_RULES.lead,
		rank: 36,
		signs: ["teleport-locked"],
	},
	fogArea: {
		cat: "fogArea",
		cluster: CLUSTER_RULES.shape,
		rank: 60,
		signs: ["encounter-all"],
	},
	// Prefabs the game names generic interaction points (restore, search): no map sign.
	interactionPoint: {
		cat: "landmark",
		cluster: CLUSTER_RULES.point,
		needsDrawn: true,
		rank: 72,
		signs: ["npc"],
	},
	// Any other prop of the map scripts: no map sign.
	landmark: {
		cat: "landmark",
		cluster: CLUSTER_RULES.point,
		needsDrawn: true,
		rank: 85,
		signs: ["npc"],
	},
	mainQuestPost: {
		cat: "quest",
		cluster: CLUSTER_RULES.lead,
		rank: 20,
		signs: ["encounter-quest"],
	},
	mocoStation: {
		cat: "travel",
		cluster: CLUSTER_RULES.lead,
		rank: 30,
		signs: ["bonfire-campaign", "bonfire"],
	},
	// The game marks monsters with a red dot (csv_client/map_dots ENEMY); the
	// "more monsters" event sign is its nearest picture of one.
	monster: {
		cat: "monster",
		cluster: CLUSTER_RULES.spawn,
		needsDrawn: true,
		ownIcon: true,
		rank: 50,
		signs: ["event-more-monsters"],
	},
	npc: {
		cat: "landmark",
		cluster: CLUSTER_RULES.point,
		rank: 72,
		signs: ["npc"],
	},
	questArea: {
		cat: "questArea",
		cluster: CLUSTER_RULES.shape,
		rank: 60,
		signs: ["encounter-quest"],
	},
	questGiver: {
		cat: "quest",
		cluster: CLUSTER_RULES.lead,
		rank: 20,
		signs: ["encounter-quest"],
	},
	riftEntrance: {
		cat: "rift",
		cluster: CLUSTER_RULES.lead,
		rank: 32,
		signs: ["passage"],
	},
	// The safe area around a mo.co station takes the game's plain station flag,
	// a one-colour sign, so it shows in the zone's own ink on its swatch.
	safeArea: {
		cat: "safeArea",
		cluster: CLUSTER_RULES.shape,
		rank: 64,
		signs: ["bonfire"],
	},
	teleportGate: {
		cat: "travel",
		cluster: CLUSTER_RULES.lead,
		rank: 32,
		signs: ["teleport"],
	},
	teleportGateLocked: {
		cat: "travel",
		cluster: CLUSTER_RULES.lead,
		rank: 36,
		signs: ["teleport-locked"],
	},
	trader: {
		cat: "landmark",
		cluster: CLUSTER_RULES.point,
		rank: 70,
		signs: ["traders"],
	},
	// "LOOK AHEAD" (TID_VIEWPOINT_EXPLORE): no map sign in the game.
	viewpoint: {
		cat: "landmark",
		cluster: CLUSTER_RULES.point,
		needsDrawn: true,
		rank: 74,
		signs: ["npc"],
	},
} as const satisfies Record<string, MarkerTypeDef>;

export type MarkerType = keyof typeof MARKER_TYPES;

/** Every type, by key. */
export const MARKER_TYPE_LIST = Object.keys(MARKER_TYPES) as MarkerType[];

/** Rank of a type (lowest is the most important). */
export const rankOf = (type: MarkerType): number => MARKER_TYPES[type].rank;

/** How the pins of a type merge with their neighbours. */
export const clusterRuleOf = (type: MarkerType): ClusterRule =>
	MARKER_TYPES[type].cluster;

/** The types of one category. */
export const typesOf = (cat: Category): MarkerType[] =>
	MARKER_TYPE_LIST.filter((type) => MARKER_TYPES[type].cat === cat);

/**
 * The type whose sign each category row shows: a type of that category with a
 * sign of its own, where it has one. Fast travel leads Travel.
 */
const CATEGORY_LEAD = {
	boss: "boss",
	campaignBoss: "campaignBoss",
	chaosFog: "chaosFog",
	chest: "chest",
	event: "event",
	fogArea: "fogArea",
	friendly: "friendly",
	landmark: "npc",
	monster: "monster",
	quest: "questGiver",
	questArea: "questArea",
	rift: "riftEntrance",
	safeArea: "safeArea",
	travel: "fastTravel",
} as const satisfies Record<Category, MarkerType>;

export const categoryType = (cat: Category): MarkerType => CATEGORY_LEAD[cat];

/** The game sign of a type: its first sign the art API serves. */
export const signOf = (
	type: MarkerType,
	byName: ReadonlyMap<string, Glyph>
): Glyph | undefined => {
	for (const name of MARKER_TYPES[type].signs) {
		const glyph = byName.get(name);
		if (glyph) {
			return glyph;
		}
	}
};

/** The sign of every category row, from its lead type. */
export const categorySigns = (
	byName: ReadonlyMap<string, Glyph>
): Partial<Record<Category, Glyph>> => {
	const signs: Partial<Record<Category, Glyph>> = {};
	for (const cat of CATEGORIES) {
		const glyph = signOf(categoryType(cat), byName);
		if (glyph) {
			signs[cat] = glyph;
		}
	}
	return signs;
};

/** The type of each record kind that has a map sign, for tiles of records without an icon. */
export const KIND_TYPE: Partial<Record<EntityKind, MarkerType>> = {
	boss: "boss",
	event: "event",
	friendly: "friendly",
	monster: "monster",
};

/**
 * Where a marker's picture comes from, for the `data-icon` hook:
 * - "own": the thing's own game icon (the item it drops);
 * - "sign": the game's map sign of its type;
 * - "needs-drawn": the game has no sign for the type; the nearest game sign
 *   shows until the drawn icon lands;
 * - "offline": the art API sent no signs, so the category's fallback shows.
 */
export type IconSource = "needs-drawn" | "offline" | "own" | "sign";

export function iconSource(thing: {
	glyph?: Glyph;
	iconUrl?: string;
	type: MarkerType;
}): IconSource {
	if (thing.iconUrl) {
		return "own";
	}
	if (!thing.glyph) {
		return "offline";
	}
	return (MARKER_TYPES[thing.type] as MarkerTypeDef).needsDrawn
		? "needs-drawn"
		: "sign";
}
