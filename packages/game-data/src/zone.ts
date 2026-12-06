import type { Stat } from "./entity";
import type { Point, Ring } from "./geometry/ring";

/**
 * Areas of a map that the game data gives a real shape, beyond single spots.
 * One schema for the importer, the API and the web; stored in the area, rift
 * or dojo record (`data.map.zones`), so it is versioned with the record.
 *
 * - chaosFog: a Chaos Fog encounter, the boxes and half tiles of its
 *   `encArea` and `areaDiagonals` in the map script's `encounters`.
 * - safeZone: one connected piece of the boxes in the map script's
 *   `safeZones`.
 */
export const ZONE_KINDS = ["chaosFog", "safeZone"] as const;
export type ZoneKind = (typeof ZONE_KINDS)[number];

export const isZoneKind = (value: string): value is ZoneKind =>
	(ZONE_KINDS as readonly string[]).includes(value);

/** When the game opens a zone, as the map script states it. */
export interface ZoneRule {
	/**
	 * The Chaos Fog encounter that has to be cleared first, as the zone id on
	 * the same map (`unblockedBy` type 2, code = the encounter's code).
	 */
	afterZone?: string;
	/** `hiddenUntilUnblocked`: the game shows nothing here until it opens. */
	hidden?: true;
	/** `blockedMsg` in English: what the game says while it is shut. */
	message?: string;
	/**
	 * A quest step of a character on the map (`unblockedBy` types 3 and 4,
	 * code = the character's entity code on the map, step = its quest step).
	 * `name` is read from the character's prop name on the map.
	 */
	quest?: { code: number; name?: string; step: number };
	/** `unblockedBy` as written: [type, code, step]. */
	unblockedBy: [number, number, number];
}

export interface MapZone {
	/**
	 * Visual centre in tiles: the inside point furthest from the edge
	 * (geometry/polylabel.ts), where the label goes.
	 */
	center: Point;
	/** Stable within the area, used for deep links like a marker id. */
	id: string;
	kind: ZoneKind;
	/** English name, for example "Chaos Fog 3" or "Safe zone". */
	label: string;
	/** TID of the name, when the game has one. */
	nameKey?: string;
	/** Outer rings and holes in tiles, filled with the even-odd rule. */
	rings: Ring[];
	rule?: ZoneRule;
	/** Map script fields the shape was read from, for the record. */
	source: string;
	stats: Stat[];
	/** Area in square tiles. */
	tiles: number;
}
