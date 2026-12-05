import { zstdDecompressSync } from "node:zlib";

import { isZstd, sizePrefixed } from "./flatbuffer";

/**
 * Supercell texture (.sctx), after sc-workshop/SupercellTexture (MIT):
 * a size-prefixed "SCTX" FlatBuffer header, a u32 length plus one size-prefixed
 * MipMap FlatBuffer per level, then the pixel data of all levels as one blob,
 * zstd-compressed when it starts with the zstd magic.
 */

/** Header field indexes (sctx_schemas/Header.fbs). */
const H = {
	flags: 6,
	height: 3,
	levels: 4,
	pixelType: 1,
	textureLength: 7,
	width: 2,
} as const;

/** MipMap field indexes (sctx_schemas/MipMapData.fbs). */
const M = { height: 1, offset: 2, width: 0 } as const;

const FLAG_PADDING = 8;

export interface SctxLevel {
	height: number;
	offset: number;
	width: number;
}

export interface Sctx {
	/** Uncompressed pixel data of every level, level 0 first. */
	data: Uint8Array;
	height: number;
	levels: SctxLevel[];
	pixelType: number;
	width: number;
}

export function parseSctx(bytes: Uint8Array): Sctx {
	const identifier = new TextDecoder().decode(bytes.subarray(8, 12));
	if (identifier !== "SCTX") {
		throw new Error("not an SCTX texture");
	}
	const { end: headerEnd, root } = sizePrefixed(bytes, 0);
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const mipsLength = view.getUint32(headerEnd, true);
	const levels: SctxLevel[] = [];
	let at = headerEnd + 4;
	const levelCount = root.u8(H.levels, 1);
	for (let i = 0; i < levelCount; i += 1) {
		const mip = sizePrefixed(bytes, at);
		levels.push({
			height: mip.root.u16(M.height),
			offset: mip.root.u32(M.offset),
			width: mip.root.u16(M.width),
		});
		at = mip.end;
	}
	let dataStart = headerEnd + 4 + mipsLength;
	// biome-ignore lint/suspicious/noBitwiseOperators: flag bits of the format
	if (root.u32(H.flags) & FLAG_PADDING) {
		dataStart = Math.ceil(dataStart / 16) * 16;
	}
	const length = root.i32(H.textureLength);
	const rest = bytes.subarray(dataStart);
	const data = isZstd(rest)
		? new Uint8Array(zstdDecompressSync(rest))
		: rest.subarray(0, length);
	if (data.length < length) {
		throw new Error(`SCTX data is ${data.length} bytes, header says ${length}`);
	}
	return {
		data,
		height: root.u16(H.height),
		levels,
		pixelType: root.u32(H.pixelType),
		width: root.u16(H.width),
	};
}
