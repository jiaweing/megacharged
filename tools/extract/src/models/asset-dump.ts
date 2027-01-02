import {
	ANIMATION_SET_ASSET,
	ASSET_LIST,
	checkTable,
	GRAPH_ASSET,
	openList,
	plainId,
	RIG_ASSET,
} from "./asset-ids";
import { idHex, UUID_BYTES } from "./prefab";

/**
 * Finds what a prefab names besides its rig, texture graphs and animation
 * set (which the models step reads), and what those assets name in turn: the
 * way to its particle effects. The names and fields of the effect assets are
 * not published, so this copies their data out of `assets.scdb` as it is,
 * for reading by eye before a reader is written (effects-dump.ts).
 */

/**
 * Types the models step already reads: not followed from a prefab, only from
 * an effect, whose picture or mesh they can be.
 */
const KNOWN_TYPES: ReadonlySet<string> = new Set([
	ANIMATION_SET_ASSET,
	GRAPH_ASSET,
	RIG_ASSET,
]);
/** Prefab, effect, emitter, material, texture graph, and the picture. */
const MAX_DEPTH = 6;
const MAX_ASSETS = 20_000;
const MAX_LISTED = 2_000_000;
const MAX_DATA_BYTES = 4 * 1024 * 1024;
const ID_DIGITS = UUID_BYTES * 2;
const UUIDS = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;

export interface DumpedAsset {
	/**
	 * The asset's own data from the list, or else its file in the APK; left
	 * out when there is neither or it is too big.
	 */
	data?: Uint8Array;
	file: string;
	/** Prefabs and assets that name it, by path or id. */
	namedBy: string[];
	type: string;
}

interface Listed {
	file: string;
	path: string;
	type: string;
}

function listAssets(db: ReturnType<typeof openList>): Map<string, Listed> {
	const rows = db
		.query(
			`SELECT assetFilename, assetType, path, uuid FROM meta LIMIT ${MAX_LISTED + 1}`
		)
		.all() as Record<string, unknown>[];
	if (rows.length > MAX_LISTED) {
		throw new Error(`${ASSET_LIST} lists more than ${MAX_LISTED} assets`);
	}
	const out = new Map<string, Listed>();
	for (const { assetFilename, assetType, path, uuid } of rows) {
		const id = typeof uuid === "string" ? plainId(uuid) : undefined;
		if (id) {
			out.set(id, {
				file: String(assetFilename ?? ""),
				path: String(path ?? ""),
				type: String(assetType ?? ""),
			});
		}
	}
	return out;
}

/** Ids of listed assets in the data: as 16 raw bytes, or written out. */
function namedIds(data: Uint8Array, listed: Map<string, Listed>): Set<string> {
	const out = new Set<string>();
	const hex = idHex(data);
	for (let at = 0; at + ID_DIGITS <= hex.length; at += 2) {
		const id = hex.slice(at, at + ID_DIGITS);
		if (listed.has(id)) {
			out.add(id);
		}
	}
	for (const [uuid] of new TextDecoder().decode(data).matchAll(UUIDS)) {
		const id = plainId(uuid.toLowerCase());
		if (id && listed.has(id)) {
			out.add(id);
		}
	}
	return out;
}

const bytesOf = (data: unknown): Uint8Array | undefined => {
	const bytes =
		typeof data === "string" ? new TextEncoder().encode(data) : data;
	return bytes instanceof Uint8Array && bytes.length <= MAX_DATA_BYTES
		? bytes
		: undefined;
};

type ReadData = (asset: Listed) => Uint8Array | undefined;

/**
 * Adds to `out` what one prefab or asset names, and returns the data of the
 * assets that were not in it yet.
 */
function follow(
	name: string,
	bytes: Uint8Array,
	listed: Map<string, Listed>,
	readData: ReadData,
	out: Map<string, DumpedAsset>,
	fromPrefab: boolean
): [id: string, data: Uint8Array][] {
	const fresh: [id: string, data: Uint8Array][] = [];
	for (const id of namedIds(bytes, listed)) {
		const asset = listed.get(id);
		if (id === name || !asset || (fromPrefab && KNOWN_TYPES.has(asset.type))) {
			continue;
		}
		const seen = out.get(id);
		if (seen) {
			seen.namedBy.push(name);
			continue;
		}
		if (out.size === MAX_ASSETS) {
			throw new Error(`the prefabs lead to more than ${MAX_ASSETS} assets`);
		}
		const { file, type } = asset;
		const data = readData(asset);
		out.set(id, { ...(data ? { data } : {}), file, namedBy: [name], type });
		if (data && data.length <= MAX_DATA_BYTES) {
			fresh.push([id, data]);
		}
	}
	return fresh;
}

/**
 * The assets the prefabs (bytes by path) lead to, by id. `readFile` gives the
 * bytes of an asset file, for the assets whose data is not in the list.
 */
export function dumpAssets(
	list: Uint8Array,
	prefabs: ReadonlyMap<string, Uint8Array>,
	readFile: (file: string) => Uint8Array | undefined = () => undefined
): Map<string, DumpedAsset> {
	const db = openList(list);
	try {
		checkTable(db, "meta", ["assetFilename", "assetType", "path", "uuid"]);
		checkTable(db, "asset", ["data", "path"]);
		const listed = listAssets(db);
		const query = db.query("SELECT data FROM asset WHERE path = ? LIMIT 1");
		const readData: ReadData = ({ file, path }) =>
			bytesOf((query.get(path) as { data: unknown } | null)?.data) ??
			readFile(file);
		const out = new Map<string, DumpedAsset>();
		let layer: [name: string, data: Uint8Array][] = [...prefabs];
		for (let depth = 0; depth < MAX_DEPTH && layer.length > 0; depth += 1) {
			layer = layer.flatMap(([name, bytes]) =>
				follow(name, bytes, listed, readData, out, depth === 0)
			);
		}
		return out;
	} finally {
		db.close();
	}
}
