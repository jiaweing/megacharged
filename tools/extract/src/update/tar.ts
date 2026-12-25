import {
	closeSync,
	createReadStream,
	createWriteStream,
	existsSync,
	mkdirSync,
	openSync,
	readdirSync,
	statSync,
	writeSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";

import { UpdateFailure } from "./outcome";

/**
 * A small streaming ustar writer and reader for the hand-over tarball, so
 * neither host needs a tar program or a new package and memory stays flat.
 * Only plain files and folders are written or accepted.
 */

const BLOCK = 512;
const NAME_LENGTH = 100;
const PREFIX_LENGTH = 155;
const MAX_ENTRIES = 100_000;
const FILE = "0";
const OLD_FILE = "\0";
const FOLDER = "5";
const DRIVE_LETTER = /^[A-Za-z]:/;

const octal = (value: number, length: number): string =>
	`${value.toString(8).padStart(length - 1, "0")}\0`;

/** Splits a long path into the ustar prefix and name fields. */
function splitPath(path: string): { name: string; prefix: string } {
	if (Buffer.byteLength(path) <= NAME_LENGTH) {
		return { name: path, prefix: "" };
	}
	for (let at = path.indexOf("/"); at > 0; at = path.indexOf("/", at + 1)) {
		const prefix = path.slice(0, at);
		const name = path.slice(at + 1);
		if (
			Buffer.byteLength(prefix) <= PREFIX_LENGTH &&
			Buffer.byteLength(name) <= NAME_LENGTH
		) {
			return { name, prefix };
		}
	}
	throw new Error(`path too long for a tar header: ${path}`);
}

const checksum = (block: Buffer): number => {
	let sum = 0;
	for (let i = 0; i < BLOCK; i += 1) {
		sum += i >= 148 && i < 156 ? 32 : (block[i] as number);
	}
	return sum;
};

export function tarHeader(path: string, size: number, type: string): Buffer {
	const block = Buffer.alloc(BLOCK);
	const { name, prefix } = splitPath(path);
	block.write(name, 0, NAME_LENGTH);
	block.write(type === FOLDER ? "0000755\0" : "0000644\0", 100);
	block.write(octal(0, 8), 108);
	block.write(octal(0, 8), 116);
	block.write(octal(size, 12), 124);
	/* Fixed time: the same content always gives the same tarball. */
	block.write(octal(0, 12), 136);
	block.write(type, 156);
	block.write("ustar\0", 257);
	block.write("00", 263);
	block.write(prefix, 345, PREFIX_LENGTH);
	block.write(`${checksum(block).toString(8).padStart(6, "0")}\0 `, 148);
	return block;
}

/** Relative paths under `root` of the listed top entries, folders first, sorted. */
function walk(root: string, top: string[]): { path: string; size: number }[] {
	const found: { path: string; size: number }[] = [];
	const visit = (path: string) => {
		const stats = statSync(join(root, path));
		if (stats.isDirectory()) {
			found.push({ path: `${path}/`, size: -1 });
			for (const name of readdirSync(join(root, path)).sort()) {
				visit(`${path}/${name}`);
			}
		} else if (stats.isFile()) {
			found.push({ path, size: stats.size });
		}
	};
	for (const name of top) {
		if (existsSync(join(root, name))) {
			visit(name);
		}
	}
	return found;
}

async function* tarBlocks(root: string, top: string[]): AsyncGenerator<Buffer> {
	for (const { path, size } of walk(root, top)) {
		if (size < 0) {
			yield tarHeader(path, 0, FOLDER);
			continue;
		}
		yield tarHeader(path, size, FILE);
		// biome-ignore lint/performance/noAwaitInLoops: files are streamed one after the other into the one tarball
		for await (const chunk of createReadStream(join(root, path))) {
			yield chunk as Buffer;
		}
		const padding = (BLOCK - (size % BLOCK)) % BLOCK;
		if (padding > 0) {
			yield Buffer.alloc(padding);
		}
	}
	yield Buffer.alloc(BLOCK * 2);
}

/** Writes the listed files and folders of `root` into a gzipped tarball. */
export async function writeTarGz(
	root: string,
	top: string[],
	target: string
): Promise<void> {
	mkdirSync(dirname(target), { recursive: true });
	await pipeline(
		Readable.from(tarBlocks(root, top)),
		createGzip({ level: 9 }),
		createWriteStream(target)
	);
}

const refuse = (message: string): never => {
	throw new UpdateFailure("refused", `tarball refused: ${message}`);
};

/**
 * Where one entry goes inside `root`; refuses absolute paths, "..", other
 * top-level names than the allowed ones, and anything that leaves `root`.
 */
export function safeEntryPath(
	root: string,
	name: string,
	allowedTop: ReadonlySet<string>
): string {
	if (name === "" || name.includes("\\") || name.includes("\0")) {
		refuse(`bad entry name ${JSON.stringify(name)}`);
	}
	if (name.startsWith("/") || DRIVE_LETTER.test(name)) {
		refuse(`absolute path ${name}`);
	}
	const parts = name.split("/").filter((part) => part !== "" && part !== ".");
	if (parts.includes("..")) {
		refuse(`path ${name} leaves the unpack folder`);
	}
	if (!allowedTop.has(parts[0] ?? "")) {
		refuse(`unexpected entry ${name}`);
	}
	const target = resolve(root, ...parts);
	if (!target.startsWith(`${root}${sep}`)) {
		refuse(`path ${name} leaves the unpack folder`);
	}
	return target;
}

const field = (block: Buffer, start: number, length: number): string => {
	const raw = block.subarray(start, start + length);
	const end = raw.indexOf(0);
	return raw.subarray(0, end < 0 ? length : end).toString("utf8");
};

interface Entry {
	name: string;
	size: number;
	type: string;
}

function readHeader(block: Buffer): Entry {
	const stored = Number.parseInt(field(block, 148, 8).trim(), 8);
	if (stored !== checksum(block)) {
		refuse("bad header checksum");
	}
	const prefix = field(block, 345, PREFIX_LENGTH);
	const name = field(block, 0, NAME_LENGTH);
	const size = Number.parseInt(field(block, 124, 12).trim() || "0", 8);
	if (!Number.isSafeInteger(size) || size < 0) {
		refuse(`bad size in the entry ${name}`);
	}
	return {
		name: prefix ? `${prefix}/${name}` : name,
		size,
		type: String.fromCharCode(block[156] as number),
	};
}

export interface UnpackLimits {
	allowedTop: ReadonlySet<string>;
	/** Largest total size of the unpacked files. */
	maxBytes: number;
	/** Largest size of one unpacked file. */
	maxFileBytes: number;
}

/** State of one streaming unpack: header, file body or padding. */
class TarUnpacker {
	bytes = 0;
	private ended = false;
	files = 0;
	private entries = 0;
	private fd: number | undefined;
	private pending = Buffer.alloc(0);
	private remaining = 0;
	private skip = 0;
	private readonly root: string;
	private readonly limits: UnpackLimits;

	constructor(root: string, limits: UnpackLimits) {
		this.root = root;
		this.limits = limits;
	}

	/** Takes the next decompressed bytes and writes what they complete. */
	feed(chunk: Buffer): void {
		this.pending = Buffer.concat([this.pending, chunk]);
		let progress = true;
		while (progress && !this.ended) {
			progress = this.advance();
		}
	}

	/** True once the end-of-archive blocks were read. */
	done(): boolean {
		return this.ended;
	}

	close(): void {
		if (this.fd !== undefined) {
			closeSync(this.fd);
			this.fd = undefined;
		}
	}

	/** Handles one piece; false when more bytes are needed. */
	private advance(): boolean {
		if (this.fd !== undefined) {
			const take = Math.min(this.remaining, this.pending.length);
			writeSync(this.fd, this.pending, 0, take);
			this.pending = this.pending.subarray(take);
			this.remaining -= take;
			if (this.remaining > 0) {
				return false;
			}
			this.close();
			return true;
		}
		if (this.skip > 0) {
			const take = Math.min(this.skip, this.pending.length);
			this.pending = this.pending.subarray(take);
			this.skip -= take;
			return this.skip === 0;
		}
		if (this.pending.length < BLOCK) {
			return false;
		}
		const block = this.pending.subarray(0, BLOCK);
		this.pending = this.pending.subarray(BLOCK);
		if (block.every((byte) => byte === 0)) {
			this.ended = true;
		} else {
			this.start(readHeader(block));
		}
		return true;
	}

	private start(entry: Entry): void {
		this.entries += 1;
		if (this.entries > MAX_ENTRIES) {
			refuse("too many entries");
		}
		const target = safeEntryPath(this.root, entry.name, this.limits.allowedTop);
		if (entry.type === FOLDER) {
			mkdirSync(target, { recursive: true });
			return;
		}
		if (entry.type !== FILE && entry.type !== OLD_FILE) {
			refuse(`entry ${entry.name} is not a plain file or folder`);
		}
		if (entry.size > this.limits.maxFileBytes) {
			refuse(
				`the file ${entry.name} is over ${this.limits.maxFileBytes} bytes`
			);
		}
		this.bytes += entry.size;
		if (this.bytes > this.limits.maxBytes) {
			refuse(`unpacked size is over ${this.limits.maxBytes} bytes`);
		}
		mkdirSync(dirname(target), { recursive: true });
		this.fd = openSync(target, "w");
		this.files += 1;
		this.remaining = entry.size;
		this.skip = (BLOCK - (entry.size % BLOCK)) % BLOCK;
	}
}

/** Unpacks a gzipped tarball into `dest` as a stream, checking every entry. */
export async function extractTarGz(
	file: string,
	dest: string,
	limits: UnpackLimits
): Promise<{ bytes: number; files: number }> {
	const root = resolve(dest);
	mkdirSync(root, { recursive: true });
	const unpacker = new TarUnpacker(root, limits);
	try {
		for await (const chunk of createReadStream(file).pipe(createGunzip())) {
			unpacker.feed(chunk as Buffer);
			if (unpacker.done()) {
				break;
			}
		}
	} finally {
		unpacker.close();
	}
	if (!unpacker.done()) {
		refuse("the tarball ends early");
	}
	return { bytes: unpacker.bytes, files: unpacker.files };
}
