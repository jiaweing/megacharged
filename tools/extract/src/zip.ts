import {
	closeSync,
	createReadStream,
	createWriteStream,
	fstatSync,
	openSync,
	readSync,
	writeFileSync,
} from "node:fs";
import { Transform } from "node:stream";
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
const MB = 1024 ** 2;
/**
 * Limits on what a zip may make this process hold in memory. The files are
 * downloads, so every size in them is a claim: the central directory of the
 * 14.4.0 asset pack is about 3 MB and its largest entry read into memory is
 * far under 100 MB.
 */
export const MAX_DIRECTORY_BYTES = 256 * MB;
export const MAX_READ_BYTES = 512 * MB;

export const METHOD_STORED = 0;
export const METHOD_DEFLATE = 8;

export interface ZipEntry {
	compressedSize: number;
	localHeaderOffset: number;
	method: number;
	name: string;
	size: number;
}

/** Where the parts of a zip file lie; the APK signature check reads these. */
export interface ZipLayout {
	centralDirectoryOffset: number;
	centralDirectorySize: number;
	/** Offset of the end of central directory record. */
	eocdOffset: number;
	fileSize: number;
	/** True when the file has a zip64 end record. */
	zip64: boolean;
}

/** Stops a stream that grows past `limit` bytes; `seen` is what went through. */
class ByteLimit extends Transform {
	seen = 0;
	private readonly limit: number;
	private readonly what: string;

	constructor(limit: number, what: string) {
		super();
		this.limit = limit;
		this.what = what;
	}

	override _transform(
		chunk: Buffer,
		_encoding: BufferEncoding,
		done: (error?: Error | null, data?: Buffer) => void
	): void {
		this.seen += chunk.length;
		if (this.seen > this.limit) {
			done(new Error(`${this.what} is larger than its ${this.limit} bytes`));
			return;
		}
		done(null, chunk);
	}
}

/** Random-access reader for a zip file on disk (zip64 aware, no full load). */
export class ZipFile {
	readonly path: string;
	readonly entries: Map<string, ZipEntry>;
	readonly layout: ZipLayout;
	private readonly fd: number;

	private constructor(
		path: string,
		fd: number,
		entries: Map<string, ZipEntry>,
		layout: ZipLayout
	) {
		this.path = path;
		this.fd = fd;
		this.entries = entries;
		this.layout = layout;
	}

	/** Offset of the central directory, used by the APK signing block reader. */
	get centralDirectoryOffset(): number {
		return this.layout.centralDirectoryOffset;
	}

	static open(path: string): ZipFile {
		const fd = openSync(path, "r");
		try {
			const { entries, layout } = readDirectory(fd);
			return new ZipFile(path, fd, entries, layout);
		} catch (error) {
			closeSync(fd);
			throw error;
		}
	}

	close(): void {
		closeSync(this.fd);
	}

	readRange(position: number, length: number): Uint8Array {
		const { fileSize } = this.layout;
		if (!(position >= 0 && length >= 0 && position + length <= fileSize)) {
			throw new RangeError(
				`read of ${length} bytes at ${position} is outside ${this.path} (${fileSize} bytes)`
			);
		}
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

	private entry(name: string): ZipEntry {
		const entry = this.entries.get(name);
		if (!entry) {
			throw new Error(`${name} is not in ${this.path}`);
		}
		if (entry.method !== METHOD_STORED && entry.method !== METHOD_DEFLATE) {
			throw new Error(`unsupported zip method ${entry.method} for ${name}`);
		}
		if (entry.method === METHOD_STORED && entry.compressedSize !== entry.size) {
			throw new Error(`${name} in ${this.path} is stored with two sizes`);
		}
		return entry;
	}

	/**
	 * One entry in memory. It is never larger than the directory says: the
	 * inflate stops at that size, and an entry over MAX_READ_BYTES is refused.
	 */
	read(name: string): Uint8Array {
		const entry = this.entry(name);
		if (entry.size > MAX_READ_BYTES || entry.compressedSize > MAX_READ_BYTES) {
			throw new Error(
				`${name} in ${this.path} is over ${MAX_READ_BYTES} bytes; not read into memory`
			);
		}
		const raw = this.readRange(this.dataOffset(entry), entry.compressedSize);
		if (entry.method === METHOD_STORED) {
			return raw;
		}
		let data: Uint8Array;
		try {
			/* One byte of room past the size shows an entry that inflates further. */
			data = new Uint8Array(
				inflateRawSync(raw, { maxOutputLength: entry.size + 1 })
			);
		} catch (error) {
			throw new Error(
				`${name} in ${this.path} does not inflate to its ${entry.size} bytes: ${(error as Error).message}`,
				{ cause: error }
			);
		}
		if (data.length !== entry.size) {
			throw new Error(
				`${name} in ${this.path} does not inflate to its ${entry.size} bytes (it gives ${data.length})`
			);
		}
		return data;
	}

	/**
	 * Streams one entry to a file; used for multi-gigabyte inner APKs. An
	 * entry over `maxBytes` is refused before a byte is written, and the
	 * written file is exactly as long as the directory says or it is an error.
	 */
	async extractTo(
		name: string,
		destination: string,
		maxBytes = Number.POSITIVE_INFINITY
	): Promise<void> {
		const entry = this.entry(name);
		if (entry.size > maxBytes) {
			throw new Error(
				`${name} in ${this.path} is ${entry.size} bytes, over the limit of ${maxBytes}`
			);
		}
		const start = this.dataOffset(entry);
		if (start + entry.compressedSize > this.layout.fileSize) {
			throw new RangeError(`${name} runs past the end of ${this.path}`);
		}
		if (entry.compressedSize === 0) {
			if (entry.size !== 0) {
				throw new Error(`${name} in ${this.path} has no data for its size`);
			}
			writeFileSync(destination, "");
			return;
		}
		const limit = new ByteLimit(entry.size, name);
		const source = createReadStream(this.path, {
			end: start + entry.compressedSize - 1,
			start,
		});
		const sink = createWriteStream(destination);
		await (entry.method === METHOD_STORED
			? pipeline(source, limit, sink)
			: pipeline(source, createInflateRaw(), limit, sink));
		if (limit.seen !== entry.size) {
			throw new Error(
				`${name} in ${this.path} unpacks to ${limit.seen} bytes, not its ${entry.size}`
			);
		}
	}
}

interface Directory {
	entries: Map<string, ZipEntry>;
	layout: ZipLayout;
}

const readAt = (
	fd: number,
	position: number,
	length: number,
	fileSize: number,
	what: string
): Uint8Array => {
	if (!(position >= 0 && length >= 0 && position + length <= fileSize)) {
		throw new Error(`bad zip file: the ${what} lies outside the file`);
	}
	const bytes = new Uint8Array(length);
	let done = 0;
	while (done < length) {
		const read = readSync(fd, bytes, done, length - done, position + done);
		if (read === 0) {
			throw new Error(`bad zip file: the ${what} is cut short`);
		}
		done += read;
	}
	return bytes;
};

function readDirectory(fd: number): Directory {
	const fileSize = fstatSync(fd).size;
	const tailLength = Math.min(fileSize, EOCD_MIN_SIZE + MAX_COMMENT);
	const tailStart = fileSize - tailLength;
	const tail = readAt(fd, tailStart, tailLength, fileSize, "end record");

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
	const zip64 =
		locator >= 0 && readU32le(tail, locator) === ZIP64_LOCATOR_SIGNATURE;
	if (zip64) {
		const zip64Offset = readU64le(tail, locator + 8);
		const record = readAt(fd, zip64Offset, 56, fileSize, "zip64 end record");
		if (readU32le(record, 0) !== ZIP64_EOCD_SIGNATURE) {
			throw new Error("bad zip64 end of central directory");
		}
		count = readU64le(record, 32);
		directorySize = readU64le(record, 40);
		directoryOffset = readU64le(record, 48);
	}
	if (directorySize > MAX_DIRECTORY_BYTES) {
		throw new Error(
			`bad zip file: a central directory of ${directorySize} bytes is over the limit of ${MAX_DIRECTORY_BYTES}`
		);
	}

	const directory = readAt(
		fd,
		directoryOffset,
		directorySize,
		fileSize,
		"central directory"
	);
	const entries = new Map<string, ZipEntry>();
	let p = 0;
	for (let n = 0; n < count; n += 1) {
		if (
			p + 46 > directory.length ||
			readU32le(directory, p) !== CENTRAL_SIGNATURE
		) {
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
	return {
		entries,
		layout: {
			centralDirectoryOffset: directoryOffset,
			centralDirectorySize: directorySize,
			eocdOffset: tailStart + eocd,
			fileSize,
			zip64,
		},
	};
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
