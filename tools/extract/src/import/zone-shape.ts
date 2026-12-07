import { TileShape } from "@mocodb/game-data/geometry/outline";
import { polylabel } from "@mocodb/game-data/geometry/polylabel";
import {
	distanceToShape,
	type Ring,
	roundRing,
	shapeArea,
} from "@mocodb/game-data/geometry/ring";
import type { MapZone, ZoneCircle } from "@mocodb/game-data/zone";

/**
 * Turns a shape read from a map script into the stored zone: its rings, the
 * label point inside it, the room around that point and the area.
 */

/** `[x, y, width, height]` in tiles, top left tile first. */
export type TileBox = [number, number, number, number];
/** `[x, y, corner]`: half of a tile, see HALF_TILE_QUARTERS in geometry/outline.ts. */
export type HalfTile = [number, number, number];

/** What a zone is, apart from its geometry. */
export type ZoneFields = Omit<
	MapZone,
	"center" | "circle" | "rings" | "room" | "tiles"
>;

const round2 = (value: number): number => Math.round(value * 100) / 100;

const isNumbers = (value: unknown, length: number): boolean =>
	Array.isArray(value) &&
	value.length === length &&
	value.every((n) => typeof n === "number" && Number.isFinite(n));

export const isBox = (value: unknown): value is TileBox => isNumbers(value, 4);
export const isHalfTile = (value: unknown): value is HalfTile =>
	isNumbers(value, 3);

/** The filled tiles of boxes and half tiles. */
export function tileShape(boxes: unknown[], halves: unknown[] = []): TileShape {
	const shape = new TileShape();
	for (const box of boxes.filter(isBox)) {
		shape.addBox(...box);
	}
	for (const [x, y, corner] of halves.filter(isHalfTile)) {
		shape.addHalfTile(x, y, corner);
	}
	return shape;
}

/** A traced shape as stored: rounded rings, label point, room around it and area. */
export type StoredShape = Pick<MapZone, "center" | "rings" | "room" | "tiles">;

/** Rings with their label point, room and area, or undefined when they have no inside. */
export function storedShape(rings: Ring[]): StoredShape | undefined {
	const center = polylabel(rings);
	if (!center) {
		return;
	}
	return {
		center: { x: round2(center.x), y: round2(center.y) },
		rings: rings.map((ring) => roundRing(ring)),
		room: round2(distanceToShape(center, rings)),
		tiles: round2(shapeArea(rings)),
	};
}

/** A zone from outline rings, or undefined when they have no inside. */
export function zoneFromRings(
	rings: Ring[],
	fields: ZoneFields
): MapZone | undefined {
	const shape = storedShape(rings);
	return shape ? { ...fields, ...shape } : undefined;
}

/** A zone from the filled tiles of a map script. */
export const zoneFromTiles = (
	shape: TileShape,
	fields: ZoneFields
): MapZone | undefined =>
	shape.empty ? undefined : zoneFromRings(shape.outline(), fields);

/** A zone the data gives as a circle: the label goes in its middle. */
export const zoneFromCircle = (
	circle: ZoneCircle,
	fields: ZoneFields
): MapZone | undefined =>
	circle.radius > 0
		? {
				...fields,
				center: { x: circle.x, y: circle.y },
				circle,
				rings: [],
				room: circle.radius,
				tiles: round2(Math.PI * circle.radius ** 2),
			}
		: undefined;
