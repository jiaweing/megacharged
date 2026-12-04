import {
	closeSync,
	createReadStream,
	createWriteStream,
	fstatSync,
	openSync,
	readSync,
} from "node:fs";
import { pipeline } from "node:stream/promises";
import { createInflateRaw, inflateRawSync } from "node:zlib";

import { readU16le, readU32le, readU64le } from "./byte-reader";

const EOCD_SIGNATURE = 0x06_05_4b_50;
const ZIP64_LOCATOR_SIGNATURE = 0x07_06_4b_50;
const ZIP64_EOCD_SIGNATURE = 0x06_06_4b_50;
const CENTRAL_SIGNATURE = 0x02_01_4b_50;
const LOCAL_SIGNATURE = 0x04_03_4b_50;
const ZIP64_EXTRA_ID = 0x00_01;
const EOCD_MIN_SIZE = 22;
const MAX_COMMENT = 0xff_ff;
const U32_MAX = 0xff_ff_ff_ff;

export const METHOD_STORED = 0;
export const METHOD_DEFLATE = 8;

export interface ZipEntry {
	compressedSize: number;
	localHeaderOffset: number;
	method: number;
	name: string;
	size: number;
}

/** Random-access reader for a zip file on disk (zip64 aware, no full load). */
export class ZipFile {
	readonly path: string;
	readonly entries: Map<string, ZipEntry>;
	/** Offset of the central directory, used by the APK signing block reader. */
	readonly centralDirectoryOffset: number;
	private readonly fd: number;

	private constructor(
		path: string,
		fd: number,
		entries: Map<string, ZipEntry>,
		centralDirectoryOffset: number
	) {
		this.path = path;
		this.fd = fd;
		this.entries = entries;
		this.centralDirectoryOffset = centralDirectoryOffset;
	}

	static open(path: string): ZipFile {
		const fd = openSync(path, "r");
		try {
			const { entries, centralDirectoryOffset } = readDirectory(fd);
			return new ZipFile(path, fd, entries, centralDirectoryOffset);
		} catch (error) {
			closeSync(fd);
			throw error;
		}
	}

	close(): void {
		closeSync(this.fd);
	}

	readRange(position: number, length: number): Uint8Array {
		const buffer = new Uint8Array(length);
		let done = 0;
		while (done < length) {
			const read = readSync(
				this.fd,
				buffer,
				done,
				length - done,
				position + done
			);
			if (read === 0) {
				throw new RangeError(
					`unexpected end of ${this.path} at ${position + done}`
				);
			}
			done += read;
		}
		return buffer;
	}

	private dataOffset(entry: ZipEntry): number {
		const header = this.readRange(entry.localHeaderOffset, 30);
		if (readU32le(header, 0) !== LOCAL_SIGNATURE) {
			throw new Error(`bad local header for ${entry.name} in ${this.path}`);
		}
		return (
			entry.localHeaderOffset +
			30 +
			readU16le(header, 26) +
			readU16le(header, 28)
		);
	}

	read(name: string): Uint8Array {
		const entry = this.entries.get(name);
		if (!entry) {
			throw new Error(`${name} is not in ${this.path}`);
		}
		const raw = this.readRange(this.dataOffset(entry), entry.compressedSize);
		if (entry.method === METHOD_STORED) {
			return raw;
		}
		if (entry.method === METHOD_DEFLATE) {
			return new Uint8Array(inflateRawSync(raw));
		}
		throw new Error(`unsupported zip method ${entry.method} for ${name}`);
	}

	/** Streams one entry to a file; used for multi-gigabyte inner APKs. */
	async extractTo(name: string, destination: string): Promise<void> {
		const entry = this.entries.get(name);
		if (!entry) {
			throw new Error(`${name} is not in ${this.path}`);
		}
		const start = this.dataOffset(entry);
		const source = createReadStream(this.path, {
			end: start + entry.compressedSize - 1,
			start,
		});
		const sink = createWriteStream(destination);
		if (entry.method === METHOD_STORED) {
			await pipeline(source, sink);
			return;
		}
		if (entry.method === METHOD_DEFLATE) {
			await pipeline(source, createInflateRaw(), sink);
			return;
		}
		throw new Error(`unsupported zip method ${entry.method} for ${name}`);
	}
}

interface Directory {
	centralDirectoryOffset: number;
	entries: Map<string, ZipEntry>;
}

function readDirectory(fd: number): Directory {
	const fileSize = fstatSync(fd).size;
	const tailLength = Math.min(fileSize, EOCD_MIN_SIZE + MAX_COMMENT);
	const tailStart = fileSize - tailLength;
	const tail = new Uint8Array(tailLength);
	readSync(fd, tail, 0, tailLength, tailStart);

	let eocd = -1;
	for (let i = tailLength - EOCD_MIN_SIZE; i >= 0; i -= 1) {
		if (readU32le(tail, i) === EOCD_SIGNATURE) {
			eocd = i;
			break;
		}
	}
	if (eocd < 0) {
		throw new Error("not a zip file (no end of central directory)");
	}

	let count = readU16le(tail, eocd + 10);
	let directorySize = readU32le(tail, eocd + 12);
	let directoryOffset = readU32le(tail, eocd + 16);

	const locator = eocd - 20;
	if (locator >= 0 && readU32le(tail, locator) === ZIP64_LOCATOR_SIGNATURE) {
		const zip64Offset = readU64le(tail, locator + 8);
		const record = new Uint8Array(56);
		readSync(fd, record, 0, 56, zip64Offset);
		if (readU32le(record, 0) !== ZIP64_EOCD_SIGNATURE) {
			throw new Error("bad zip64 end of central directory");
		}
		count = readU64le(record, 32);
		directorySize = readU64le(record, 40);
		directoryOffset = readU64le(record, 48);
	}

	const directory = new Uint8Array(directorySize);
	readSync(fd, directory, 0, directorySize, directoryOffset);
	const entries = new Map<string, ZipEntry>();
	let p = 0;
	for (let n = 0; n < count; n += 1) {
		if (readU32le(directory, p) !== CENTRAL_SIGNATURE) {
			throw new Error(`bad central directory record ${n}`);
		}
		const entry = parseCentralRecord(directory, p);
		entries.set(entry.name, entry);
		p +=
			46 +
			readU16le(directory, p + 28) +
			readU16le(directory, p + 30) +
			readU16le(directory, p + 32);
	}
	return { centralDirectoryOffset: directoryOffset, entries };
}

function parseCentralRecord(directory: Uint8Array, p: number): ZipEntry {
	const nameLength = readU16le(directory, p + 28);
	const extraLength = readU16le(directory, p + 30);
	const name = new TextDecoder().decode(
		directory.subarray(p + 46, p + 46 + nameLength)
	);
	let size = readU32le(directory, p + 24);
	let compressedSize = readU32le(directory, p + 20);
	let localHeaderOffset = readU32le(directory, p + 42);

	let extra = p + 46 + nameLength;
	const extraEnd = extra + extraLength;
	while (extra + 4 <= extraEnd) {
		const id = readU16le(directory, extra);
		const length = readU16le(directory, extra + 2);
		if (id === ZIP64_EXTRA_ID) {
			let field = extra + 4;
			if (size === U32_MAX) {
				size = readU64le(directory, field);
				field += 8;
			}
			if (compressedSize === U32_MAX) {
				compressedSize = readU64le(directory, field);
				field += 8;
			}
			if (localHeaderOffset === U32_MAX) {
				localHeaderOffset = readU64le(directory, field);
			}
		}
		extra += 4 + length;
	}
	return {
		compressedSize,
		localHeaderOffset,
		method: readU16le(directory, p + 10),
		name,
		size,
	};
}
