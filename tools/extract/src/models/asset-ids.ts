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
const SET_COLUMNS = ["data", "path"] as const;
const MAX_SET_BYTES = 4 * 1024 * 1024;

/** Asset types the models step follows. */
export const RIG_ASSET = "SCW";
export const GRAPH_ASSET = "AssetRogueTextureGraph";
export const ANIMATION_SET_ASSET = "rAssetAnimationSet";
const WANTED_TYPES = [RIG_ASSET, GRAPH_ASSET, ANIMATION_SET_ASSET] as const;

/** The animation type "idle" in every animation set of 14.4.0. */
export const IDLE_TYPE = "7a3378b4-8ba7-4495-65db-14012f393ef8";
const CLIP_EXT = ".glb";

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

/** Opens the asset list read only, with the schema's own code off. */
export function openList(list: Uint8Array): Database {
	if (list.length > MAX_LIST_BYTES) {
		throw new Error(
			`${ASSET_LIST} of ${list.length} bytes is over ${MAX_LIST_BYTES}`
		);
	}
	const db = Database.deserialize(list, { readonly: true, strict: true });
	db.run("PRAGMA trusted_schema = OFF");
	return db;
}

/** Throws unless `name` is a plain table with every one of `columns`. */
export function checkTable(
	db: Database,
	name: string,
	columns: readonly string[]
): void {
	const table = db
		.query("SELECT type FROM sqlite_schema WHERE name = ?")
		.get(name) as { type?: unknown } | null;
	if (table?.type !== "table") {
		throw new Error(`${ASSET_LIST} has no table ${name}`);
	}
	const has = new Set(
		(
			db.query("SELECT name FROM pragma_table_info(?)").all(name) as {
				name: unknown;
			}[]
		).map((row) => row.name)
	);
	for (const column of columns) {
		if (!has.has(column)) {
			throw new Error(`${ASSET_LIST} table ${name} has no column ${column}`);
		}
	}
}

/** Rigs, texture graphs and animation sets by id, from the bytes of `assets.scdb`. */
export function readAssetIds(list: Uint8Array): Map<string, AssetId> {
	const db = openList(list);
	try {
		checkTable(db, "meta", COLUMNS);
		const rows = db
			.query(
				`SELECT assetFilename, assetType, uuid FROM meta WHERE assetType IN (${WANTED_TYPES.map(() => "?").join(", ")}) LIMIT ${MAX_ROWS + 1}`
			)
			.all(...WANTED_TYPES) as Record<(typeof COLUMNS)[number], unknown>[];
		if (rows.length > MAX_ROWS) {
			throw new Error(
				`${ASSET_LIST} lists more than ${MAX_ROWS} rigs, texture graphs and animation sets`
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

/** Tells rig, texture graph and animation set ids apart, for readPrefab. */
export const idKind =
	(ids: Map<string, AssetId>) =>
	(id: string): IdKind => {
		const type = ids.get(id)?.type;
		if (type === RIG_ASSET) {
			return "rig";
		}
		if (type === ANIMATION_SET_ASSET) {
			return "animations";
		}
		return type === GRAPH_ASSET ? "graph" : undefined;
	};

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const arrayOf = (value: unknown): unknown[] =>
	Array.isArray(value) ? value : [];

/**
 * The first clip of a set's idle: the first segment track of the first idle
 * variant (a set may weigh several idles; the site plays one).
 */
function setIdle(json: unknown): string | undefined {
	const idle = arrayOf(isRecord(json) ? json.animationTypes : undefined).find(
		(type) => isRecord(type) && type.UUID === IDLE_TYPE
	);
	for (const variant of arrayOf(isRecord(idle) ? idle.variants : undefined)) {
		for (const track of arrayOf(
			isRecord(variant) ? variant.segmentTracks : undefined
		)) {
			const glb = isRecord(track) ? track.glb : undefined;
			if (typeof glb === "string") {
				return glb.toLowerCase();
			}
		}
	}
}

/** A set's JSON text, when its data is text or bytes under the cap. */
function setText(data: unknown): string | undefined {
	if (typeof data === "string") {
		return data.length <= MAX_SET_BYTES ? data : undefined;
	}
	if (data instanceof Uint8Array && data.length <= MAX_SET_BYTES) {
		return new TextDecoder().decode(data);
	}
}

/**
 * The idle clip of every animation set (by set id) whose idle is a clip
 * (an SCW `.glb`) of `ids`; a set without one, or whose JSON does not read,
 * is left out.
 */
export function readSetIdles(
	list: Uint8Array,
	ids: Map<string, AssetId>
): Map<string, string> {
	const db = openList(list);
	try {
		checkTable(db, "meta", [...COLUMNS, "path"]);
		checkTable(db, "asset", SET_COLUMNS);
		const rows = db
			.query(
				`SELECT meta.uuid AS uuid, asset.data AS data FROM meta JOIN asset ON asset.path = meta.path WHERE meta.assetType = ? LIMIT ${MAX_ROWS + 1}`
			)
			.all(ANIMATION_SET_ASSET) as { data: unknown; uuid: unknown }[];
		if (rows.length > MAX_ROWS) {
			throw new Error(
				`${ASSET_LIST} lists more than ${MAX_ROWS} animation sets`
			);
		}
		const out = new Map<string, string>();
		for (const { data, uuid } of rows) {
			const set = typeof uuid === "string" ? plainId(uuid) : undefined;
			const text = setText(data);
			if (!(set && text)) {
				continue;
			}
			let json: unknown;
			try {
				json = JSON.parse(text);
			} catch {
				continue;
			}
			const glb = setIdle(json);
			const clip = glb ? ids.get(plainId(glb) ?? "") : undefined;
			if (clip?.type === RIG_ASSET && clip.path.endsWith(CLIP_EXT)) {
				out.set(set, clip.path);
			}
		}
		return out;
	} finally {
		db.close();
	}
}
