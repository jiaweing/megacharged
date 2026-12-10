import { zstdDecompressSync } from "node:zlib";

import { type FbTable, isZstd, sizePrefixed } from "./flatbuffer";

/**
 * Supercell SC2 (.sc version 5), after sc-workshop/SupercellFlash
 * (supercell-flash/sc2_schemas, MIT). Layout: "SC", u32 version, a
 * size-prefixed Header FlatBuffer, then the zstd-compressed body. In the body,
 * offset 0 holds the size-prefixed DataStorage (strings, vertex and frame
 * buffers, matrix banks); `resources_offset` holds the size-prefixed chunks
 * ExportNames, TextFields, Shapes, MovieClips, MovieClipModifiers, Textures.
 */

export interface ScMatrix {
	a: number;
	b: number;
	c: number;
	d: number;
	tx: number;
	ty: number;
}

export interface ScColor {
	/** Multipliers and additions per channel, 0 to 255 (255 multiplier = 1). */
	add: [number, number, number];
	alpha: number;
	mul: [number, number, number];
}

export interface ScVertex {
	/** Texture coordinates, 0 to 1. */
	u: number;
	v: number;
	x: number;
	y: number;
}

export interface ScShape {
	commands: { points: ScVertex[]; texture: number }[];
	id: number;
}

export interface ScFrameElement {
	child: number;
	/** Index into the clip's matrix bank colors, or undefined for none. */
	color?: number;
	/** Index into the clip's matrix bank matrices, or undefined for identity. */
	matrix?: number;
}

export interface ScMovieClip {
	bank: number;
	childIds: number[];
	frames: { elements: ScFrameElement[]; label?: string }[];
	id: number;
}

export interface ScTexture {
	/**
	 * Set for a texture of a classic .sc file (version 1 to 4, see sc1.ts):
	 * `ktx` when `data` is a KTX 1 file, else raw pixels of the classic pixel
	 * type, stored in 32 x 32 blocks when `blocks` is set.
	 */
	classic?: { blocks: boolean; ktx: boolean };
	/** Inline pixel data when the texture is not in an external file. */
	data: Uint8Array;
	external?: string;
	format: number;
	height: number;
	pixelType: number;
	width: number;
}

export interface ScFile {
	banks: { colors: ScColor[]; matrices: ScMatrix[] }[];
	/** Export name to display object id. */
	exports: Map<string, number>;
	movieClips: Map<number, ScMovieClip>;
	shapes: Map<number, ScShape>;
	textures: ScTexture[];
	version: number;
}

const HEADER = {
	compressedSize: 11,
	externalBanks: 12,
	resourcesOffset: 8,
	scalePrecision: 1,
	translationPrecision: 0,
} as const;
const STORAGE = { banks: 6, frameElements: 4, points: 5, strings: 0 } as const;
const VERTEX_SIZE = 12;
const NONE = 0xff_ff;

/** Precision enum: 2 = twips (/20), 3 = optimized (/1024), else as is. */
const precision = (value: number): number => {
	if (value === 2) {
		return 20;
	}
	return value === 3 ? 1024 : 1;
};

function readVersion(bytes: Uint8Array): number {
	if (bytes[0] !== 0x53 || bytes[1] !== 0x43) {
		throw new Error("not a Supercell .sc file");
	}
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const big = view.getUint32(2, false);
	return big <= 4 ? big : view.getUint32(2, true);
}

function readBanks(storage: FbTable, header: FbTable): ScFile["banks"] {
	const scale = precision(header.u32(HEADER.scalePrecision));
	const move = precision(header.u32(HEADER.translationPrecision));
	return storage.tables(STORAGE.banks).map((bank) => {
		const full = bank.structs(0, 24, (v, o) => ({
			a: v.getFloat32(o, true),
			b: v.getFloat32(o + 4, true),
			c: v.getFloat32(o + 8, true),
			d: v.getFloat32(o + 12, true),
			tx: v.getFloat32(o + 16, true),
			ty: v.getFloat32(o + 20, true),
		}));
		const half = bank.structs(2, 12, (v, o) => ({
			a: v.getInt16(o, true) / scale,
			b: v.getInt16(o + 2, true) / scale,
			c: v.getInt16(o + 4, true) / scale,
			d: v.getInt16(o + 6, true) / scale,
			tx: v.getInt16(o + 8, true) / move,
			ty: v.getInt16(o + 10, true) / move,
		}));
		const colors = bank.structs(1, 7, (v, o) => ({
			add: [v.getUint8(o + 4), v.getUint8(o + 5), v.getUint8(o + 6)] as [
				number,
				number,
				number,
			],
			alpha: v.getUint8(o + 3),
			mul: [v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2)] as [
				number,
				number,
				number,
			],
		}));
		return { colors, matrices: full.length > 0 ? full : half };
	});
}

function readShapes(chunk: FbTable, points: Uint8Array): Map<number, ScShape> {
	const view = new DataView(
		points.buffer,
		points.byteOffset,
		points.byteLength
	);
	const shapes = new Map<number, ScShape>();
	for (const shape of chunk.tables(0)) {
		const commands = shape
			.structs(1, 16, (v, o) => ({
				count: v.getUint32(o + 8, true),
				first: v.getUint32(o + 12, true),
				texture: v.getUint32(o + 4, true),
			}))
			.map(({ count, first, texture }) => {
				const vertices: ScVertex[] = [];
				for (let i = 0; i < count; i += 1) {
					const at = (first + i) * VERTEX_SIZE;
					vertices.push({
						u: view.getUint16(at + 8, true) / NONE,
						v: view.getUint16(at + 10, true) / NONE,
						x: view.getFloat32(at, true),
						y: view.getFloat32(at + 4, true),
					});
				}
				return { points: vertices, texture };
			});
		const id = shape.u16(0);
		shapes.set(id, { commands, id });
	}
	return shapes;
}

function readMovieClips(
	chunk: FbTable,
	elements: Uint16Array,
	strings: string[]
): Map<number, ScMovieClip> {
	const clips = new Map<number, ScMovieClip>();
	const optional = (value: number | undefined) =>
		value === undefined || value === NONE ? undefined : value;
	for (const clip of chunk.tables(0)) {
		const long = clip.structs(8, 8, (v, o) => ({
			count: v.getUint32(o, true),
			label: v.getUint32(o + 4, true),
		}));
		const counts =
			long.length > 0
				? long
				: clip.structs(12, 2, (v, o) => ({
						count: v.getUint16(o, true),
						label: 0,
					}));
		let at = clip.u32(9, 0xff_ff_ff_ff);
		const frames = counts.map(({ count, label }) => {
			const frameElements: ScFrameElement[] = [];
			for (let i = 0; i < count; i += 1, at += 3) {
				frameElements.push({
					child: elements[at] as number,
					color: optional(elements[at + 2]),
					matrix: optional(elements[at + 1]),
				});
			}
			return { elements: frameElements, label: strings[label] || undefined };
		});
		const id = clip.u16(0);
		clips.set(id, {
			bank: clip.u32(10),
			childIds: [...clip.u16s(5)],
			frames,
			id,
		});
	}
	return clips;
}

function readTextures(chunk: FbTable): ScTexture[] {
	return chunk.tables(0).map((set) => {
		const texture = set.table(1) ?? set.table(0);
		if (!texture) {
			throw new Error("texture set without a texture");
		}
		return {
			data: texture.bytesOf(4),
			external: texture.string(5),
			format: texture.u8(0),
			height: texture.u16(3),
			pixelType: texture.u8(1),
			width: texture.u16(2),
		};
	});
}

export function parseSc2(bytes: Uint8Array): ScFile {
	const version = readVersion(bytes);
	if (version !== 5) {
		throw new Error(`.sc version ${version} is not supported (only 5)`);
	}
	const { end: bodyStart, root: header } = sizePrefixed(bytes, 6);
	if (header.u32(HEADER.externalBanks) > 0) {
		throw new Error("external matrix banks are not supported");
	}
	const compressed = header.u32(HEADER.compressedSize);
	const raw = bytes.subarray(
		bodyStart,
		compressed > 0 ? bodyStart + compressed : bytes.length
	);
	const body = isZstd(raw) ? new Uint8Array(zstdDecompressSync(raw)) : raw;
	const storage = sizePrefixed(body, 0).root;
	const strings = storage.strings(STORAGE.strings);
	const chunks: FbTable[] = [];
	let at = header.u32(HEADER.resourcesOffset);
	while (chunks.length < 6) {
		const chunk = sizePrefixed(body, at);
		chunks.push(chunk.root);
		at = chunk.end;
	}
	const [exportChunk, , shapeChunk, clipChunk, , textureChunk] = chunks as [
		FbTable,
		FbTable,
		FbTable,
		FbTable,
		FbTable,
		FbTable,
	];
	const ids = exportChunk.u16s(0);
	const names = exportChunk.u32s(1);
	const exports = new Map<string, number>();
	ids.forEach((id, i) => {
		exports.set(strings[names[i] as number] ?? `#${i}`, id);
	});
	return {
		banks: readBanks(storage, header),
		exports,
		movieClips: readMovieClips(
			clipChunk,
			storage.u16s(STORAGE.frameElements),
			strings
		),
		shapes: readShapes(shapeChunk, storage.bytesOf(STORAGE.points)),
		textures: readTextures(textureChunk),
		version,
	};
}
