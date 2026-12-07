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
	/** The game has no sign for this type; `signs` is the nearest one it has. */
	needsDrawn?: true;
	/** The thing's own game icon (the item it drops) comes before the sign. */
	ownIcon?: true;
	/** Names of the game's map signs, best first. */
	signs: readonly string[];
}

export const MARKER_TYPES = {
	boss: { cat: "boss", ownIcon: true, signs: ["boss"] },
	campaignBoss: { cat: "campaignBoss", ownIcon: true, signs: ["boss"] },
	chaosFog: { cat: "chaosFog", signs: ["encounter-all"] },
	chest: { cat: "chest", signs: ["chest"] },
	event: { cat: "event", ownIcon: true, signs: ["event-moco"] },
	fastTravel: { cat: "travel", signs: ["teleport-camapign", "teleport"] },
	fastTravelLocked: { cat: "travel", signs: ["teleport-locked"] },
	fogArea: { cat: "fogArea", signs: ["encounter-all"] },
	// Prefabs the game names generic interaction points (restore, search): no map sign.
	interactionPoint: { cat: "landmark", needsDrawn: true, signs: ["npc"] },
	// Any other prop of the map scripts: no map sign.
	landmark: { cat: "landmark", needsDrawn: true, signs: ["npc"] },
	mainQuestPost: { cat: "quest", signs: ["encounter-quest"] },
	mocoStation: { cat: "travel", signs: ["bonfire-campaign", "bonfire"] },
	// The game marks monsters with a red dot (csv_client/map_dots ENEMY); the
	// "more monsters" event sign is its nearest picture of one.
	monster: {
		cat: "monster",
		needsDrawn: true,
		ownIcon: true,
		signs: ["event-more-monsters"],
	},
	npc: { cat: "landmark", signs: ["npc"] },
	questArea: { cat: "questArea", signs: ["encounter-quest"] },
	questGiver: { cat: "quest", signs: ["encounter-quest"] },
	riftEntrance: { cat: "rift", signs: ["passage"] },
	// The safe area around a mo.co station takes the game's plain station flag,
	// a one-colour sign, so it shows in the zone's own ink on its swatch.
	safeArea: { cat: "safeArea", signs: ["bonfire"] },
	teleportGate: { cat: "travel", signs: ["teleport"] },
	teleportGateLocked: { cat: "travel", signs: ["teleport-locked"] },
	trader: { cat: "landmark", signs: ["traders"] },
	// "LOOK AHEAD" (TID_VIEWPOINT_EXPLORE): no map sign in the game.
	viewpoint: { cat: "landmark", needsDrawn: true, signs: ["npc"] },
} as const satisfies Record<string, MarkerTypeDef>;

export type MarkerType = keyof typeof MARKER_TYPES;

/** Every type, in the order of the table. */
export const MARKER_TYPE_LIST = Object.keys(MARKER_TYPES) as MarkerType[];

export const isMarkerType = (value: string): value is MarkerType =>
	Object.hasOwn(MARKER_TYPES, value);

export const typeDef = (type: MarkerType): MarkerTypeDef => MARKER_TYPES[type];

/** The types of one category, in the order of the table. */
export const typesOf = (cat: Category): MarkerType[] =>
	MARKER_TYPE_LIST.filter((type) => MARKER_TYPES[type].cat === cat);

/**
 * The type whose sign a category row shows: its first type with a sign of its
 * own. Fast travel leads Travel.
 */
export function categoryType(cat: Category): MarkerType {
	const types = typesOf(cat);
	const lead =
		types.find((type) => !(MARKER_TYPES[type] as MarkerTypeDef).needsDrawn) ??
		types[0];
	if (!lead) {
		throw new Error(`No marker type in category ${cat}`);
	}
	return lead;
}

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
