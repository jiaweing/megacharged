import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { ExtractedData } from "../src/import/load";
import type { ZonePlacement } from "../src/map-zones";
import { encodePng } from "../src/png";
import { tempDir } from "./helpers";

/* A made-up game in the shape run.ts writes, for the import and gate tests. */

type Rows = Record<string, unknown>[];
export type FixtureTables = Record<string, { name: string; rows: Rows }[]>;

export interface FixtureMap {
	/**
	 * Layout rows, "#" for ground and "." for blocked; sets the map size and
	 * writes the layout PNG. Without it the map is 8 by 8 and has no image.
	 */
	ground?: string[];
	/** Zone placements as run.ts writes them; replaces the ones made from `zones`. */
	placements?: ZonePlacement[];
	/** Prefab names; prefab N (from 0) gets code N + 1 at tile (N + 0.5, 1.5). */
	prefabs?: string[];
	/** Map scripts as the extractor writes them (quest step lists, encounters). */
	scripts?: unknown[];
	/** Zone names; each becomes one single-tile spawn placement. */
	zones?: string[];
}

const FIXTURE_TILE_PIXELS = 4;
const GROUND_RGBA = [143, 179, 121, 255] as const;

/** The layout PNG of map-render.ts for rows of "#" (ground) and "." (blocked). */
export function layoutPng(rows: string[]): Uint8Array {
	const height = rows.length;
	const width = rows[0]?.length ?? 0;
	const w = width * FIXTURE_TILE_PIXELS;
	const rgba = new Uint8Array(w * height * FIXTURE_TILE_PIXELS * 4);
	rows.forEach((row, ty) => {
		[...row].forEach((cell, tx) => {
			if (cell !== "#") {
				return;
			}
			for (let py = 0; py < FIXTURE_TILE_PIXELS; py += 1) {
				for (let px = 0; px < FIXTURE_TILE_PIXELS; px += 1) {
					const y = ty * FIXTURE_TILE_PIXELS + py;
					const x = tx * FIXTURE_TILE_PIXELS + px;
					rgba.set(GROUND_RGBA, (y * w + x) * 4);
				}
			}
		});
	});
	return encodePng(w, height * FIXTURE_TILE_PIXELS, rgba);
}

/** A placement of one tile, or a box, the way map-zones.ts measures it. */
export const placement = (
	zone: string,
	minX: number,
	minY: number,
	maxX = minX,
	maxY = minY
): ZonePlacement => ({
	maxX,
	maxY,
	minX,
	minY,
	tiles: (maxX - minX + 1) * (maxY - minY + 1),
	x: (minX + maxX + 1) / 2,
	y: (minY + maxY + 1) / 2,
	zone,
});

export interface Fixture {
	english: Record<string, string>;
	/** Event files by name, as run.ts copies them to events/<name>.json. */
	events?: Record<string, unknown>;
	/** Files the extractor could not read, for the unreadable-files brake. */
	failures?: { error: string; file: string }[];
	/** Game version of the manifest; 1.0.0 when not given. */
	gameVersion?: string;
	maps?: Record<string, FixtureMap>;
	/** By table name inside csv_logic. */
	tables: FixtureTables;
	worlds?: Record<string, unknown>;
}

/** One table entry with a single row; the row gets its Name like the real tables. */
export const entry = (name: string, row: Record<string, unknown> = {}) => ({
	name,
	rows: [{ Name: name, ...row }],
});

/** An enabled open world scene row of battle_scenes.csv. */
export const area = (name: string, row: Record<string, unknown> = {}) =>
	entry(name, {
		SceneJSON: `scene/${name.toLowerCase()}.json`,
		SceneType: "OpenWorld",
		WorldType: "Meadowland",
		...row,
	});

export const rift = (name: string, row: Record<string, unknown> = {}) =>
	area(name, { SceneType: "Dungeon", TimeInSeconds: 180, ...row });

const DEFAULT_MAP_TILES = 8;

const REQUIRED_TABLES = [
	"battle_scenes",
	"characters",
	"gear",
	"questlines",
	"skills",
	"zones",
];

/** Writes the fixture to a temp folder and opens it like import.ts does. */
export function writeExtract(fixture: Fixture): ExtractedData {
	const dir = tempDir();
	const write = (path: string, value: unknown) => {
		mkdirSync(dirname(join(dir, path)), { recursive: true });
		writeFileSync(join(dir, path), JSON.stringify(value));
	};
	const maps = fixture.maps ?? {};
	const worlds = fixture.worlds ?? {};
	const events = fixture.events ?? {};
	const gameVersion = fixture.gameVersion ?? "1.0.0";
	write("manifest.json", {
		contentVersion: `${gameVersion}.1`,
		events: Object.keys(events),
		failures: fixture.failures ?? [],
		gameVersion,
		maps: Object.keys(maps),
		mapTilePixels: 4,
		worlds: Object.keys(worlds),
	});
	write("localization/en.json", fixture.english);
	for (const name of REQUIRED_TABLES) {
		write(`tables/csv_logic/${name}.json`, fixture.tables[name] ?? []);
	}
	for (const [name, entries] of Object.entries(fixture.tables)) {
		write(`tables/csv_logic/${name}.json`, entries);
	}
	for (const [name, event] of Object.entries(events)) {
		write(`events/${name}.json`, event);
	}
	for (const [name, world] of Object.entries(worlds)) {
		write(`worlds/${name}.json`, world);
	}
	for (const [name, map] of Object.entries(maps)) {
		const zones =
			map.placements ??
			(map.zones ?? []).map((zone, index) => placement(zone, index, 0));
		write(`maps/${name}.json`, {
			height: map.ground?.length ?? DEFAULT_MAP_TILES,
			markerLayers: [],
			name,
			prefabs: (map.prefabs ?? []).map((prefab, index) => ({
				code: index + 1,
				name: prefab,
				rotation: 0,
				scale: 1,
				x: index + 0.5,
				y: 1.5,
			})),
			scripts: map.scripts ?? [],
			width: map.ground?.[0]?.length ?? DEFAULT_MAP_TILES,
			zoneNames: [...new Set(zones.map((zone) => zone.zone))],
			zones,
		});
		if (map.ground) {
			writeFileSync(join(dir, "maps", `${name}.png`), layoutPng(map.ground));
		}
	}
	return new ExtractedData(dir);
}
