import { Database } from "bun:sqlite";

import type { CsvRow, TableEntry } from "./csv";
import { ASSET_LIST } from "./models/asset-ids";

/**
 * The game's cosmetics (skins, hats, outfits, mounts, emotes): one JSON file
 * per item, kept in the asset list (`assets.scdb`, models/asset-ids.ts) as
 * rows of type rAssetCosmetic whose JSON is in the table `asset`. They become
 * `tables/cosmetics.json`, in the form of every other table (one entry per
 * item, named by the item's file stem, "cos_akira_weapon_epic_01_a"), so
 * the import reads them as it reads gear.csv.
 *
 * Only plain values are kept (numbers, text, flags); the item's model is
 * given by id (`graphicAsset`), which becomes `GraphicsAsset`, the prefab
 * path ("sc3d/pf_akira_weapon_epic_01_a") as gear.csv writes it. The item's
 * global id in the asset list (`meta.globalid`) becomes `GlobalId`: the
 * game's events name a cosmetic they give out by it (a reward's `Skin.skin`).
 *
 * The file comes from the game: it is opened from memory, read only, with
 * the schema's own code off, and the item count and each item's size are
 * capped.
 */

export const COSMETICS_TABLE = "cosmetics";
const COSMETIC_TYPE = "rAssetCosmetic";
const MAX_ITEMS = 50_000;
const MAX_ITEM_BYTES = 64 * 1024;
const MAX_TEXT = 256;
const ITEM_PATH = /^sc3d\/(cos_[\w-]+)$/;

/** The prefab path of an asset id, when the id names one. */
type PrefabOf = (uuid: string) => string | undefined;

const plainValue = (value: unknown): string | number | boolean | undefined => {
	if (typeof value === "boolean") {
		return value;
	}
	if (typeof value === "number") {
		return Number.isFinite(value) ? value : undefined;
	}
	return typeof value === "string" && value.length <= MAX_TEXT
		? value
		: undefined;
};

/** One item's row: its plain values, with its model as `GraphicsAsset`. */
export function cosmeticRow(
	json: Record<string, unknown>,
	prefabOf: PrefabOf,
	globalId?: unknown
): CsvRow {
	const row: CsvRow = {};
	for (const [key, value] of Object.entries(json)) {
		const plain = plainValue(value);
		if (plain !== undefined) {
			row[key] = plain;
		}
	}
	const prefab =
		typeof json.graphicAsset === "string"
			? prefabOf(json.graphicAsset)
			: undefined;
	if (prefab) {
		row.GraphicsAsset = prefab;
	}
	if (typeof globalId === "number" && Number.isSafeInteger(globalId)) {
		row.GlobalId = globalId;
	}
	return row;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** Every cosmetic of the asset list, as table entries in path order. */
export function readCosmetics(list: Uint8Array): TableEntry[] {
	const db = Database.deserialize(list, { readonly: true, strict: true });
	try {
		db.run("PRAGMA trusted_schema = OFF");
		const tables = new Set(
			(
				db
					.query(
						"SELECT name FROM sqlite_schema WHERE type = 'table' AND name IN ('meta', 'asset')"
					)
					.all() as { name: unknown }[]
			).map((row) => row.name)
		);
		if (!(tables.has("meta") && tables.has("asset"))) {
			throw new Error(`${ASSET_LIST} has no tables meta and asset`);
		}
		const prefabs = new Map<string, string>();
		for (const { path, uuid } of db
			.query(
				`SELECT path, uuid FROM meta WHERE assetType = 'AssetRogueRuntimeScene' LIMIT ${MAX_ITEMS * 10}`
			)
			.all() as { path: unknown; uuid: unknown }[]) {
			if (
				typeof path === "string" &&
				typeof uuid === "string" &&
				path.length <= MAX_TEXT
			) {
				prefabs.set(uuid, path);
			}
		}
		const rows = db
			.query(
				`SELECT meta.path AS path, meta.globalid AS globalId, asset.data AS data FROM meta JOIN asset ON asset.path = meta.path WHERE meta.assetType = ? ORDER BY meta.path LIMIT ${MAX_ITEMS + 1}`
			)
			.all(COSMETIC_TYPE) as {
			data: unknown;
			globalId: unknown;
			path: unknown;
		}[];
		if (rows.length > MAX_ITEMS) {
			throw new Error(`${ASSET_LIST} lists more than ${MAX_ITEMS} cosmetics`);
		}
		const out: TableEntry[] = [];
		const decoder = new TextDecoder();
		for (const { data, globalId, path } of rows) {
			const name =
				typeof path === "string" ? ITEM_PATH.exec(path)?.[1] : undefined;
			if (
				!(name && data instanceof Uint8Array) ||
				data.length > MAX_ITEM_BYTES
			) {
				continue;
			}
			let json: unknown;
			try {
				json = JSON.parse(decoder.decode(data));
			} catch {
				continue;
			}
			if (isRecord(json)) {
				out.push({
					name,
					rows: [cosmeticRow(json, (uuid) => prefabs.get(uuid), globalId)],
				});
			}
		}
		return out;
	} finally {
		db.close();
	}
}
