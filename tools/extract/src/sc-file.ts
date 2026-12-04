import { readU32le } from "./byte-reader";
import { decodeLzma } from "./lzma";

/**
 * Supercell ships CSV tables as LZMA with a shortened header: the properties
 * byte, a 4-byte dictionary size, then a 4-byte (not 8-byte) unpacked size.
 */
const LZMA_HEADER_SIZE = 9;
const LZMA_PROPS_BYTE = 0x5d;

export const isScLzma = (bytes: Uint8Array): boolean =>
	bytes.length > LZMA_HEADER_SIZE &&
	bytes[0] === LZMA_PROPS_BYTE &&
	bytes[1] === 0;

/** Returns the unpacked bytes for LZMA-packed files and the input otherwise. */
export function unpackScFile(bytes: Uint8Array): Uint8Array {
	if (!isScLzma(bytes)) {
		return bytes;
	}
	const size = readU32le(bytes, 5);
	return decodeLzma(bytes[0] as number, bytes.subarray(LZMA_HEADER_SIZE), size);
}
