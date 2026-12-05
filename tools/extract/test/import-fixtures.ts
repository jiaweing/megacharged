import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { ExtractedData } from "../src/import/load";
import { tempDir } from "./helpers";

/* A made-up game in the shape run.ts writes, for the import and gate tests. */

type Rows = Record<string, unknown>[];
export type FixtureTables = Record<string, { name: string; rows: Rows }[]>;

export interface FixtureMap {
	/** Prefab names; prefab N (from 0) gets code N + 1 at tile (N + 0.5, 1.5). */
	prefabs?: string[];
	/** Map scripts as the extractor writes them (quest step lists, encounters). */
	scripts?: unknown[];
	/** Zone names; each becomes one single-tile spawn placement. */
	zones?: string[];
}

export interface Fixture {
	english: Record<string, string>;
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
	const gameVersion = fixture.gameVersion ?? "1.0.0";
	write("manifest.json", {
		contentVersion: `${gameVersion}.1`,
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
	for (const [name, world] of Object.entries(worlds)) {
		write(`worlds/${name}.json`, world);
	}
	for (const [name, map] of Object.entries(maps)) {
		write(`maps/${name}.json`, {
			height: 8,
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
			width: 8,
			zoneNames: map.zones ?? [],
			zones: (map.zones ?? []).map((zone, index) => ({
				maxX: index,
				maxY: 0,
				minX: index,
				minY: 0,
				tiles: 1,
				x: index + 0.5,
				y: 0.5,
				zone,
			})),
		});
	}
	return new ExtractedData(dir);
}
