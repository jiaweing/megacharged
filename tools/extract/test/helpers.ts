import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";

import { ART_HASH_LENGTH } from "../src/art/art-files";
import { crc32 } from "../src/png";

export const fixture = (name: string): string =>
	join(import.meta.dir, "fixtures", name);

export const tempDir = (): string =>
	mkdtempSync(join(tmpdir(), "mocodb-extract-"));

const contentHash = (label: string): string =>
	createHash("sha256").update(label).digest("hex").slice(0, ART_HASH_LENGTH);

/**
 * A picture file name as the art step writes it (a content hash plus
 * ".webp"), made from a label so a test can name the file it means.
 */
export const artFile = (label: string): string => `${contentHash(label)}.webp`;

/** A model file name as the models step writes it, made from a label. */
export const modelFile = (label: string): string => `${contentHash(label)}.glb`;

/** The message of the error a call throws, or an empty text when it does not. */
export const messageOf = (call: () => unknown): string => {
	try {
		call();
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
	return "";
};

interface ZipInput {
	data: Uint8Array;
	deflate?: boolean;
	name: string;
}

const u16 = (value: number): number[] => [value & 0xff, (value >>> 8) & 0xff];
const u32 = (value: number): number[] => [
	value & 0xff,
	(value >>> 8) & 0xff,
	(value >>> 16) & 0xff,
	(value >>> 24) & 0xff,
];
const u64 = (value: number): number[] => [
	...u32(value),
	...u32(Math.floor(value / 2 ** 32)),
];

/** Builds a zip archive in memory; `beforeDirectory` is inserted before the central directory. */
export function buildZip(
	files: ZipInput[],
	beforeDirectory: Uint8Array = new Uint8Array()
): Uint8Array {
	const parts: number[] = [];
	const central: number[] = [];
	for (const file of files) {
		const name = new TextEncoder().encode(file.name);
		const body = file.deflate
			? new Uint8Array(deflateRawSync(file.data))
			: file.data;
		const method = file.deflate ? 8 : 0;
		const crc = crc32(file.data);
		const offset = parts.length;
		parts.push(
			...u32(0x04_03_4b_50),
			...u16(20),
			...u16(0),
			...u16(method),
			...u32(0),
			...u32(crc),
			...u32(body.length),
			...u32(file.data.length),
			...u16(name.length),
			...u16(0),
			...name,
			...body
		);
		central.push(
			...u32(0x02_01_4b_50),
			...u16(20),
			...u16(20),
			...u16(0),
			...u16(method),
			...u32(0),
			...u32(crc),
			...u32(body.length),
			...u32(file.data.length),
			...u16(name.length),
			...u16(0),
			...u16(0),
			...u16(0),
			...u16(0),
			...u32(0),
			...u32(offset),
			...name
		);
	}
	parts.push(...beforeDirectory);
	const directoryOffset = parts.length;
	parts.push(
		...central,
		...u32(0x06_05_4b_50),
		...u16(0),
		...u16(0),
		...u16(files.length),
		...u16(files.length),
		...u32(central.length),
		...u32(directoryOffset),
		...u16(0)
	);
	return new Uint8Array(parts);
}

const prefixed = (bytes: Uint8Array | number[]): number[] => [
	...u32(bytes.length),
	...bytes,
];

/**
 * An APK Signing Block that only lists a certificate: no digest, no
 * signature, no key. Before the signature was verified this passed as
 * "signed by that certificate"; now it must be refused. signApk
 * (apk-signer.ts) makes real signatures.
 */
export function buildSigningBlock(certificateDer: Uint8Array): Uint8Array {
	const signedData = [...prefixed([]), ...prefixed(prefixed(certificateDer))];
	const signer = prefixed(signedData);
	const value = prefixed(prefixed(signer));
	const pair = [...u64(value.length + 4), ...u32(0x71_09_87_1a), ...value];
	const size = pair.length + 8 + 16;
	return new Uint8Array([
		...u64(size),
		...pair,
		...u64(size),
		...new TextEncoder().encode("APK Sig Block 42"),
	]);
}

export const writeTemp = (
	dir: string,
	name: string,
	data: Uint8Array
): string => {
	const path = join(dir, name);
	writeFileSync(path, data);
	return path;
};

/** Supercell VInt encoder, the inverse of ByteReader.vint. */
export function encodeVint(value: number): number[] {
	const negative = value < 0;
	let rest = Math.abs(value);
	const bytes: number[] = [];
	let first = (rest & 0x3f) | (negative ? 0x40 : 0);
	rest = Math.floor(rest / 64);
	if (rest > 0) {
		first |= 0x80;
	}
	bytes.push(first);
	while (rest > 0) {
		let next = rest & 0x7f;
		rest = Math.floor(rest / 128);
		if (rest > 0) {
			next |= 0x80;
		}
		bytes.push(next);
	}
	return bytes;
}

export const encodeString = (text: string): number[] => {
	const bytes = new TextEncoder().encode(text);
	return [
		(bytes.length >>> 24) & 0xff,
		(bytes.length >>> 16) & 0xff,
		(bytes.length >>> 8) & 0xff,
		bytes.length & 0xff,
		...bytes,
	];
};
