import { Database } from "bun:sqlite";

import type { IdKind } from "./prefab";

/**
 * The game's asset list: `assets.scdb` in the APK is an SQLite database whose
 * table `meta` gives every asset its 16 byte id (`uuid`, written
 * 8-4-4-4-12), type (`assetType`) and file (`assetFilename`). Prefabs point
 * at their rig and texture graphs by these ids (prefab.ts).
 *
 * The file comes from the game, so it is opened from memory, read only, with
 * the schema's own code switched off (`trusted_schema`), and only the one
 * table is read: it must be a plain table with the expected columns, every
 * row is checked, and the row count is capped.
 */

export const ASSET_LIST = "assets.scdb";
const MAX_LIST_BYTES = 256 * 1024 * 1024;
const MAX_ROWS = 500_000;
const MAX_PATH = 256;
const UUID =
	/^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})$/;
const ASSET_PATH = /^[\w./-]+$/;
const COLUMNS = ["assetFilename", "assetType", "uuid"] as const;

/** Asset types the models step follows. */
export const RIG_ASSET = "SCW";
export const GRAPH_ASSET = "AssetRogueTextureGraph";
const WANTED_TYPES = [RIG_ASSET, GRAPH_ASSET] as const;

export interface AssetId {
	/** Asset path in the APK (`assetFilename`). */
	path: string;
	type: string;
}

/** Id as 32 lowercase hex digits (the form prefab.ts reads). */
export const plainId = (uuid: string): string | undefined => {
	const match = UUID.exec(uuid);
	return match ? match.slice(1).join("") : undefined;
};

const safePath = (path: string): boolean =>
	path.length <= MAX_PATH &&
	ASSET_PATH.test(path) &&
	!path.startsWith("/") &&
	!path.split("/").includes("..");

/** Rigs and texture graphs by id, from the bytes of `assets.scdb`. */
export function readAssetIds(list: Uint8Array): Map<string, AssetId> {
	if (list.length > MAX_LIST_BYTES) {
		throw new Error(
			`${ASSET_LIST} of ${list.length} bytes is over ${MAX_LIST_BYTES}`
		);
	}
	const db = Database.deserialize(list, { readonly: true, strict: true });
	try {
		db.run("PRAGMA trusted_schema = OFF");
		const table = db
			.query("SELECT type FROM sqlite_schema WHERE name = 'meta'")
			.get() as { type?: unknown } | null;
		if (table?.type !== "table") {
			throw new Error(`${ASSET_LIST} has no table meta`);
		}
		const columns = new Set(
			(
				db.query("SELECT name FROM pragma_table_info('meta')").all() as {
					name: unknown;
				}[]
			).map((row) => row.name)
		);
		for (const column of COLUMNS) {
			if (!columns.has(column)) {
				throw new Error(`${ASSET_LIST} table meta has no column ${column}`);
			}
		}
		const rows = db
			.query(
				`SELECT assetFilename, assetType, uuid FROM meta WHERE assetType IN (${WANTED_TYPES.map(() => "?").join(", ")}) LIMIT ${MAX_ROWS + 1}`
			)
			.all(...WANTED_TYPES) as Record<(typeof COLUMNS)[number], unknown>[];
		if (rows.length > MAX_ROWS) {
			throw new Error(
				`${ASSET_LIST} lists more than ${MAX_ROWS} rigs and texture graphs`
			);
		}
		// A row whose id or file name does not read is left out (14.4.0 has four,
		// player items with "(2)" or "!!" in the name); a prefab that names one
		// then fails as naming an unknown asset.
		const out = new Map<string, AssetId>();
		for (const { assetFilename, assetType, uuid } of rows) {
			const id = typeof uuid === "string" ? plainId(uuid) : undefined;
			if (
				id &&
				typeof assetType === "string" &&
				typeof assetFilename === "string" &&
				safePath(assetFilename)
			) {
				out.set(id, { path: assetFilename, type: assetType });
			}
		}
		return out;
	} finally {
		db.close();
	}
}

/** Tells rig and texture graph ids apart, for readPrefab. */
export const idKind =
	(ids: Map<string, AssetId>) =>
	(id: string): IdKind => {
		const type = ids.get(id)?.type;
		if (type === RIG_ASSET) {
			return "rig";
		}
		return type === GRAPH_ASSET ? "graph" : undefined;
	};
