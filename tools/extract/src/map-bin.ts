import { ByteReader } from "./byte-reader";

/** Fixed point used by prefab positions and rotations: 1.0 = 65536. */
export const FIXED_ONE = 65_536;
const TILE_RECORD_BYTES = 8;
const HEADER_FLAG_BYTES = 2;
const MAX_SCRIPT_LENGTH = 4_000_000;
/**
 * The second header byte is the map format. Formats up to this one (game 8.x,
 * spring 2025) keep a table of 16-byte asset ids after the tiles and have no
 * prefab section; later formats dropped the table and added named prefabs.
 */
const LAST_ASSET_ID_FORMAT = 0x0a;
/**
 * Formats up to this one (game 2.x beta, 2023) name their assets instead: a
 * table of tile asset names and a table of object asset names come before the
 * zone names. What follows the zones (object placements by guid) is not read,
 * so these maps have no marker layers.
 */
const LAST_NAMED_ASSET_FORMAT = 0x07;
const ASSET_ID_BYTES = 16;
/** The asset id table has one extra byte before entry 4, 12, 20 and so on. */
const ASSET_ID_GROUP = 8;
const ASSET_ID_FIRST_GROUP_BYTE = 4;

/** Tile bit fields, counted on the 64-bit little-endian tile record. */
const HI_BLOCKED_BIT = 38 - 32;
const HI_PASSAGE_BIT = 37 - 32;
const HI_EDGE_BIT = 39 - 32;
const HI_ZONE_LOW_SHIFT = 44 - 32;
const HI_GROUND_SHIFT = 48 - 32;
const NIBBLE = 0x0f;
const ZONE_HIGH_MASK = 0x03;

export interface MapPrefab {
	/** Entity code, the id quests use to refer to this NPC or object. */
	code: number;
	name: string;
	/** Rotation in degrees. */
	rotation: number;
	scale: number;
	/** Position in tiles (fractional). */
	x: number;
	y: number;
}

export interface MarkerLayer {
	id: string;
	points: { x: number; y: number }[];
}

export interface MapBin {
	headerFlags: number;
	height: number;
	markerLayers: MarkerLayer[];
	prefabs: MapPrefab[];
	/** JSON documents embedded in the map (quest scripts, encounters, dialogue). */
	scripts: unknown[];
	tileHi: Uint32Array;
	/** Low and high 32 bits of each 64-bit tile record, row major. */
	tileLo: Uint32Array;
	width: number;
	zoneNames: string[];
}

export const tileBlocked = (map: MapBin, index: number): boolean =>
	(((map.tileHi[index] as number) >>> HI_BLOCKED_BIT) & 1) === 1;

export const tilePassage = (map: MapBin, index: number): boolean =>
	(((map.tileHi[index] as number) >>> HI_PASSAGE_BIT) & 1) === 1;

export const tileEdge = (map: MapBin, index: number): boolean =>
	(((map.tileHi[index] as number) >>> HI_EDGE_BIT) & 1) === 1;

export const tileGround = (map: MapBin, index: number): number =>
	((map.tileHi[index] as number) >>> HI_GROUND_SHIFT) & NIBBLE;

/** Index into `zoneNames` (0 is the empty name, meaning no zone). */
export const tileZone = (map: MapBin, index: number): number => {
	const hi = map.tileHi[index] as number;
	return ((hi >>> HI_ZONE_LOW_SHIFT) & NIBBLE) | ((hi & ZONE_HIGH_MASK) << 4);
};

const readStrings = (reader: ByteReader, count: number): string[] =>
	Array.from({ length: count }, () => reader.string());

const readVintArray = (reader: ByteReader): number[] => {
	const count = reader.vint();
	return Array.from({ length: count }, () => reader.vint());
};

function readPrefabs(reader: ByteReader): MapPrefab[] {
	const names = readStrings(reader, reader.vint());
	const xs = readVintArray(reader);
	const ys = readVintArray(reader);
	const rotations = readVintArray(reader);
	const scales = readVintArray(reader);
	const codes = readVintArray(reader);
	return names.map((name, i) => ({
		code: codes[i] ?? 0,
		name,
		rotation: (rotations[i] ?? 0) / FIXED_ONE,
		scale: (scales[i] ?? FIXED_ONE) / FIXED_ONE,
		x: (xs[i] ?? 0) / FIXED_ONE,
		y: (ys[i] ?? 0) / FIXED_ONE,
	}));
}

/** Skips the asset id table of an old map; nothing the importer uses is in it. */
function skipAssetIds(reader: ByteReader): void {
	const count = reader.vint();
	if (count < 0) {
		throw new Error(`asset id count ${count} is negative`);
	}
	const groupBytes = Math.floor(
		(count + ASSET_ID_GROUP - 1 - ASSET_ID_FIRST_GROUP_BYTE) / ASSET_ID_GROUP
	);
	reader.offset += count * ASSET_ID_BYTES + groupBytes;
}

const isJsonStart = (byte: number | undefined): boolean =>
	byte === 0x5b || byte === 0x7b;
const isJsonEnd = (byte: number | undefined): boolean =>
	byte === 0x5d || byte === 0x7d;

/** Finds length-prefixed JSON documents in the rest of the map file. */
function scanScripts(bytes: Uint8Array, from: number): unknown[] {
	const found: unknown[] = [];
	const decoder = new TextDecoder();
	let i = from;
	while (i + 5 < bytes.length) {
		const length =
			((bytes[i] as number) << 24) |
			((bytes[i + 1] as number) << 16) |
			((bytes[i + 2] as number) << 8) |
			(bytes[i + 3] as number);
		const end = i + 4 + length;
		const plausible =
			length > 1 &&
			length < MAX_SCRIPT_LENGTH &&
			end <= bytes.length &&
			isJsonStart(bytes[i + 4]) &&
			isJsonEnd(bytes[end - 1]);
		if (plausible) {
			try {
				found.push(JSON.parse(decoder.decode(bytes.subarray(i + 4, end))));
				i = end;
				continue;
			} catch {
				// Not a JSON document after all; keep scanning byte by byte.
			}
		}
		i += 1;
	}
	return found;
}

export function parseMapBin(bytes: Uint8Array): MapBin {
	const reader = new ByteReader(bytes, HEADER_FLAG_BYTES);
	const headerFlags = ((bytes[0] as number) << 8) | (bytes[1] as number);
	const width = reader.vint();
	const height = reader.vint();
	reader.u8();
	const tileCount = reader.vint();
	if (tileCount !== width * height) {
		throw new Error(
			`tile count ${tileCount} does not match ${width}x${height}`
		);
	}
	const tileLo = new Uint32Array(tileCount);
	const tileHi = new Uint32Array(tileCount);
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	for (let i = 0; i < tileCount; i += 1) {
		const at = reader.offset + i * TILE_RECORD_BYTES;
		tileLo[i] = view.getUint32(at, true);
		tileHi[i] = view.getUint32(at + 4, true);
	}
	reader.offset += tileCount * TILE_RECORD_BYTES;
	const format = bytes[1] as number;
	if (format <= LAST_NAMED_ASSET_FORMAT) {
		readStrings(reader, reader.vint());
		readStrings(reader, reader.vint());
		const zoneNames = readStrings(reader, reader.vint());
		return {
			headerFlags,
			height,
			markerLayers: [],
			prefabs: [],
			scripts: scanScripts(bytes, reader.offset),
			tileHi,
			tileLo,
			width,
			zoneNames,
		};
	}
	const sections = readSections(
		bytes,
		reader.offset,
		format <= LAST_ASSET_ID_FORMAT
	);
	return {
		headerFlags,
		height,
		markerLayers: sections.markerLayers,
		prefabs: sections.prefabs,
		scripts: scanScripts(bytes, sections.end),
		tileHi,
		tileLo,
		width,
		zoneNames: sections.zoneNames,
	};
}

interface MapSections {
	end: number;
	markerLayers: MarkerLayer[];
	prefabs: MapPrefab[];
	zoneNames: string[];
}

function readLayout(
	bytes: Uint8Array,
	from: number,
	assetIds: boolean
): MapSections {
	const reader = new ByteReader(bytes, from);
	if (assetIds) {
		skipAssetIds(reader);
	}
	const zoneNames = readStrings(reader, reader.vint());
	const layerIds = readStrings(reader, reader.vint());
	const layerCount = reader.vint();
	const markerLayers: MarkerLayer[] = [];
	for (let n = 0; n < layerCount; n += 1) {
		const packed = readVintArray(reader);
		markerLayers.push({
			id: layerIds[n] ?? "",
			points: packed.map((value) => ({
				x: Math.floor(value / FIXED_ONE),
				y: value % FIXED_ONE,
			})),
		});
	}
	const prefabs = assetIds ? [] : readPrefabs(reader);
	return { end: reader.offset, markerLayers, prefabs, zoneNames };
}

/**
 * Zones, marker layers and prefabs after the tiles. Format 0x0a has two
 * layouts: game 8.x keeps the asset id table and has no prefabs, game 9.x to
 * 13.x (still 0x0a) already has the current layout. The table layout is only
 * taken when it reads through and its first zone is the empty name, which
 * every map has; otherwise the current layout is read.
 */
function readSections(
	bytes: Uint8Array,
	from: number,
	maybeAssetIds: boolean
): MapSections {
	if (maybeAssetIds) {
		try {
			const old = readLayout(bytes, from, true);
			if (old.zoneNames[0] === "") {
				return old;
			}
		} catch {
			// Not the asset id layout; read the current one below.
		}
	}
	return readLayout(bytes, from, false);
}
