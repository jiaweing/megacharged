import { zstdDecompressSync } from "node:zlib";

import { isZstd } from "./flatbuffer";
import type {
	ScColor,
	ScFile,
	ScFrameElement,
	ScMatrix,
	ScMovieClip,
	ScShape,
	ScTexture,
	ScVertex,
} from "./sc2";

/**
 * Supercell's classic .sc format (versions 1 to 4), used by mo.co builds up to
 * 2.x, after sc-workshop/SupercellFlash (MIT). Layout: "SC", u32 version
 * (big-endian; version 4 is followed by the real version), u32 hash length
 * and the hash, then a zstd-compressed body. Version 4 files may end with a
 * "START" metadata block after the body. The body of an .sc file starts with
 * the object counts and the export table, then a stream of tags (u8 tag,
 * i32 length, data) up to tag 0. Its textures hold no pixels; those are the
 * tags of the "<name>_tex.sc" file next to it, in the same order.
 */

const TEXTURE_TAGS = new Set([1, 16, 19, 24, 27, 28, 29, 34, 45]);
/** Texture tags whose pixels are stored in 32 x 32 blocks. */
const BLOCK_TEXTURE_TAGS = new Set([27, 28, 29]);
const KTX_TEXTURE = 45;
const SHAPE_TAGS = new Set([2, 18]);
const CLIP_TAGS = new Set([10, 12, 14, 35, 49]);
/** Clip tags that store one blend byte per child. */
const CLIP_BLEND_TAGS = new Set([12, 35]);
const MATRIX = 8;
const MATRIX_PRECISE = 36;
const COLOR = 9;
const MATRIX_BANK = 42;
const FRAME = 11;
const CLIP_BANK = 41;
const NONE = 0xff_ff;
const TWIPS = 20;
const END_MARK = "START";

class Reader {
	readonly bytes: Uint8Array;
	readonly view: DataView;
	at: number;

	constructor(bytes: Uint8Array, at = 0) {
		this.bytes = bytes;
		this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		this.at = at;
	}

	private need(count: number): void {
		if (this.at + count > this.bytes.length) {
			throw new Error(
				`.sc read of ${count} bytes at ${this.at} passes the end (${this.bytes.length})`
			);
		}
	}

	u8(): number {
		this.need(1);
		const value = this.bytes[this.at] as number;
		this.at += 1;
		return value;
	}

	u16(): number {
		this.need(2);
		const value = this.view.getUint16(this.at, true);
		this.at += 2;
		return value;
	}

	i32(): number {
		this.need(4);
		const value = this.view.getInt32(this.at, true);
		this.at += 4;
		return value;
	}

	u32(): number {
		this.need(4);
		const value = this.view.getUint32(this.at, true);
		this.at += 4;
		return value;
	}

	/** u8 length then ASCII; length 255 is no string. */
	string(): string | undefined {
		const length = this.u8();
		if (length === 0xff) {
			return;
		}
		this.need(length);
		const text = new TextDecoder("latin1").decode(
			this.bytes.subarray(this.at, this.at + length)
		);
		this.at += length;
		return text;
	}

	bytesOf(count: number): Uint8Array {
		this.need(count);
		const out = this.bytes.subarray(this.at, this.at + count);
		this.at += count;
		return out;
	}
}

/** The .sc version: 1 to 4 here, 5 and up for SC2. */
export function scVersion(bytes: Uint8Array): number {
	if (bytes.length < 6 || bytes[0] !== 0x53 || bytes[1] !== 0x43) {
		throw new Error("not a Supercell .sc file");
	}
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const big = view.getUint32(2, false);
	return big <= 4 ? big : view.getUint32(2, true);
}

/** The decompressed body of a classic .sc or _tex.sc file. */
export function sc1Body(bytes: Uint8Array): Uint8Array {
	const version = scVersion(bytes);
	if (version > 4) {
		throw new Error(`.sc version ${version} is not a classic .sc file`);
	}
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let at = version === 4 ? 10 : 6;
	if (at + 4 > bytes.length) {
		throw new Error(".sc header passes the end of the file");
	}
	const hashLength = view.getUint32(at, false);
	at += 4 + hashLength;
	const raw = bytes.subarray(at);
	if (!isZstd(raw)) {
		throw new Error(
			`.sc version ${version} body is not zstd (only zstd is supported)`
		);
	}
	const mark = new TextEncoder().encode(END_MARK);
	const end = lastIndexOf(raw, mark);
	if (version === 4 && end > 0) {
		try {
			return new Uint8Array(zstdDecompressSync(raw.subarray(0, end)));
		} catch {
			/* "START" was inside the compressed data: read the whole rest. */
		}
	}
	return new Uint8Array(zstdDecompressSync(raw));
}

function lastIndexOf(haystack: Uint8Array, needle: Uint8Array): number {
	outer: for (let i = haystack.length - needle.length; i >= 0; i -= 1) {
		for (let j = 0; j < needle.length; j += 1) {
			if (haystack[i + j] !== needle[j]) {
				continue outer;
			}
		}
		return i;
	}
	return -1;
}

/** Calls `onTag` for each tag up to tag 0 or the end; the reader stands at the data. */
function eachTag(
	reader: Reader,
	onTag: (tag: number, length: number, reader: Reader) => void
): void {
	while (reader.at < reader.bytes.length) {
		const tag = reader.u8();
		const length = reader.i32();
		if (tag === 0) {
			return;
		}
		if (length < 0 || reader.at + length > reader.bytes.length) {
			throw new Error(`.sc tag ${tag} of ${length} bytes passes the end`);
		}
		const end = reader.at + length;
		onTag(tag, length, reader);
		reader.at = end;
	}
}

interface TextureHead {
	blocks: boolean;
	height: number;
	pixelType: number;
	tag: number;
	width: number;
}

function readTextureHead(tag: number, reader: Reader): TextureHead {
	if (tag === KTX_TEXTURE) {
		/* u32 KTX length, then the same head as the other texture tags. */
		reader.u32();
	}
	const pixelType = reader.u8();
	const width = reader.u16();
	const height = reader.u16();
	return {
		blocks: BLOCK_TEXTURE_TAGS.has(tag),
		height,
		pixelType,
		tag,
		width,
	};
}

/** The pixel data of each texture tag of a _tex.sc body, in order. */
export function readTexFile(bytes: Uint8Array): ScTexture[] {
	const out: ScTexture[] = [];
	eachTag(new Reader(sc1Body(bytes)), (tag, length, reader) => {
		if (!TEXTURE_TAGS.has(tag)) {
			return;
		}
		const start = reader.at;
		const head = readTextureHead(tag, reader);
		const data = reader.bytesOf(length - (reader.at - start));
		out.push(toTexture(head, data));
	});
	return out;
}

function toTexture(head: TextureHead, data: Uint8Array): ScTexture {
	return {
		classic: { blocks: head.blocks, ktx: head.tag === KTX_TEXTURE },
		data,
		format: 0,
		height: head.height,
		pixelType: head.pixelType,
		width: head.width,
	};
}

function readShape(
	tag: number,
	reader: Reader,
	textures: TextureHead[]
): ScShape {
	const id = reader.u16();
	reader.u16(); /* command count */
	if (tag === 18) {
		reader.u16(); /* vertex count of all commands */
	}
	const commands: ScShape["commands"] = [];
	eachTag(reader, (command, _length, inner) => {
		if (command !== 4 && command !== 17 && command !== 22) {
			return;
		}
		const texture = inner.u8();
		const count = command === 4 ? 4 : inner.u8();
		const xy: { x: number; y: number }[] = [];
		for (let i = 0; i < count; i += 1) {
			xy.push({ x: inner.i32() / TWIPS, y: inner.i32() / TWIPS });
		}
		const head = textures[texture];
		const uScale = command === 22 ? NONE : (head?.width ?? NONE);
		const vScale = command === 22 ? NONE : (head?.height ?? NONE);
		const points: ScVertex[] = xy.map(({ x, y }) => ({
			u: inner.u16() / uScale,
			v: inner.u16() / vScale,
			x,
			y,
		}));
		/* A classic command is a triangle fan; the renderer reads strips. */
		for (let i = 1; i + 1 < points.length; i += 1) {
			commands.push({
				points: [
					points[0] as ScVertex,
					points[i] as ScVertex,
					points[i + 1] as ScVertex,
				],
				texture,
			});
		}
	});
	return { commands, id };
}

function readClip(tag: number, reader: Reader): ScMovieClip {
	const id = reader.u16();
	reader.u8(); /* frame rate */
	const frameCount = reader.u16();
	const elementCount = reader.u32();
	const elements: ScFrameElement[] = [];
	for (let i = 0; i < elementCount; i += 1) {
		const child = reader.u16();
		const matrix = reader.u16();
		const color = reader.u16();
		elements.push({
			child,
			color: color === NONE ? undefined : color,
			matrix: matrix === NONE ? undefined : matrix,
		});
	}
	const childCount = reader.u16();
	const childIds: number[] = [];
	for (let i = 0; i < childCount; i += 1) {
		childIds.push(reader.u16());
	}
	if (CLIP_BLEND_TAGS.has(tag)) {
		reader.bytesOf(childCount);
	}
	for (let i = 0; i < childCount; i += 1) {
		reader.string();
	}
	let bank = 0;
	let used = 0;
	const frames: ScMovieClip["frames"] = [];
	eachTag(reader, (inner, _length, data) => {
		if (inner === CLIP_BANK) {
			bank = data.u8();
			return;
		}
		if (inner !== FRAME || frames.length >= frameCount) {
			return;
		}
		const count = data.u16();
		const label = data.string();
		frames.push({
			elements: elements.slice(used, used + count),
			label: label || undefined,
		});
		used += count;
	});
	return { bank, childIds, frames, id };
}

/**
 * Parses a classic .sc file. `readTex` returns the bytes of its _tex.sc file,
 * read only when the .sc itself holds no pixels.
 */
export function parseSc1(bytes: Uint8Array, readTex: () => Uint8Array): ScFile {
	const version = scVersion(bytes);
	const reader = new Reader(sc1Body(bytes));
	for (let i = 0; i < 6; i += 1) {
		reader.u16(); /* shape, clip, texture, text field, matrix, color counts */
	}
	reader.bytesOf(5);
	const exportCount = reader.u16();
	const ids: number[] = [];
	for (let i = 0; i < exportCount; i += 1) {
		ids.push(reader.u16());
	}
	const exports = new Map<string, number>();
	for (let i = 0; i < exportCount; i += 1) {
		exports.set(reader.string() ?? `#${i}`, ids[i] as number);
	}
	const banks: ScFile["banks"] = [{ colors: [], matrices: [] }];
	const shapes = new Map<number, ScShape>();
	const movieClips = new Map<number, ScMovieClip>();
	const heads: TextureHead[] = [];
	const inline: (Uint8Array | undefined)[] = [];
	eachTag(reader, (tag, length, data) => {
		const start = data.at;
		const bank = banks.at(-1) as ScFile["banks"][number];
		if (TEXTURE_TAGS.has(tag)) {
			heads.push(readTextureHead(tag, data));
			const rest = length - (data.at - start);
			inline.push(rest > 0 ? data.bytesOf(rest) : undefined);
		} else if (SHAPE_TAGS.has(tag)) {
			const shape = readShape(tag, data, heads);
			shapes.set(shape.id, shape);
		} else if (CLIP_TAGS.has(tag)) {
			const clip = readClip(tag, data);
			movieClips.set(clip.id, clip);
		} else if (tag === MATRIX || tag === MATRIX_PRECISE) {
			const scale = tag === MATRIX ? 1024 : 65_535;
			bank.matrices.push(readMatrix(data, scale));
		} else if (tag === COLOR) {
			bank.colors.push(readColor(data));
		} else if (tag === MATRIX_BANK) {
			banks.push({ colors: [], matrices: [] });
		}
	});
	let textures: ScTexture[];
	if (heads.length > 0 && inline.every((data) => data === undefined)) {
		const external = readTexFile(readTex());
		if (external.length < heads.length) {
			throw new Error(
				`_tex.sc has ${external.length} textures, the .sc names ${heads.length}`
			);
		}
		textures = external.slice(0, heads.length);
	} else {
		textures = heads.map((head, i) =>
			toTexture(head, inline[i] ?? new Uint8Array())
		);
	}
	return { banks, exports, movieClips, shapes, textures, version };
}

function readMatrix(reader: Reader, scale: number): ScMatrix {
	const a = reader.i32() / scale;
	const b = reader.i32() / scale;
	const c = reader.i32() / scale;
	const d = reader.i32() / scale;
	return { a, b, c, d, tx: reader.i32() / TWIPS, ty: reader.i32() / TWIPS };
}

function readColor(reader: Reader): ScColor {
	const add: ScColor["add"] = [reader.u8(), reader.u8(), reader.u8()];
	const alpha = reader.u8();
	const mul: ScColor["mul"] = [reader.u8(), reader.u8(), reader.u8()];
	return { add, alpha, mul };
}
