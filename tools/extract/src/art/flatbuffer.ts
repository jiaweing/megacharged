/**
 * Minimal read-only FlatBuffers access, enough for Supercell's SC2 (.sc) and
 * SCTX (.sctx) files. A table starts with a signed offset back to its vtable;
 * the vtable lists, per field, the byte offset of that field in the table
 * (0 = absent, use the schema default). Offsets to tables, vectors and
 * strings are unsigned and relative to where they are stored.
 */
export class FbTable {
	readonly bytes: Uint8Array;
	readonly pos: number;
	private readonly view: DataView;
	private readonly vtable: number;
	private readonly vtableSize: number;

	constructor(bytes: Uint8Array, pos: number) {
		this.bytes = bytes;
		this.pos = pos;
		this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		this.vtable = pos - this.view.getInt32(pos, true);
		this.vtableSize = this.view.getUint16(this.vtable, true);
	}

	/** Absolute position of field `index`, or undefined when it is absent. */
	private field(index: number): number | undefined {
		const entry = 4 + index * 2;
		if (entry >= this.vtableSize) {
			return;
		}
		const offset = this.view.getUint16(this.vtable + entry, true);
		return offset === 0 ? undefined : this.pos + offset;
	}

	has(index: number): boolean {
		return this.field(index) !== undefined;
	}

	u8(index: number, fallback = 0): number {
		const at = this.field(index);
		return at === undefined ? fallback : this.view.getUint8(at);
	}

	u16(index: number, fallback = 0): number {
		const at = this.field(index);
		return at === undefined ? fallback : this.view.getUint16(at, true);
	}

	u32(index: number, fallback = 0): number {
		const at = this.field(index);
		return at === undefined ? fallback : this.view.getUint32(at, true);
	}

	i32(index: number, fallback = 0): number {
		const at = this.field(index);
		return at === undefined ? fallback : this.view.getInt32(at, true);
	}

	/** The `size` bytes of an inline struct field, or undefined when absent. */
	struct(index: number, size: number): Uint8Array | undefined {
		const at = this.field(index);
		if (at === undefined) {
			return;
		}
		if (at + size > this.bytes.length) {
			throw new RangeError(`struct field ${index} runs past the buffer`);
		}
		return this.bytes.subarray(at, at + size);
	}

	private target(index: number): number | undefined {
		const at = this.field(index);
		return at === undefined ? undefined : at + this.view.getUint32(at, true);
	}

	table(index: number): FbTable | undefined {
		const at = this.target(index);
		return at === undefined ? undefined : new FbTable(this.bytes, at);
	}

	string(index: number): string | undefined {
		const at = this.target(index);
		return at === undefined ? undefined : readString(this.bytes, at);
	}

	/** Start (after the length) and element count of a vector field. */
	vector(index: number): { count: number; start: number } {
		const at = this.target(index);
		if (at === undefined) {
			return { count: 0, start: 0 };
		}
		return { count: this.view.getUint32(at, true), start: at + 4 };
	}

	bytesOf(index: number): Uint8Array {
		const { count, start } = this.vector(index);
		return this.bytes.subarray(start, start + count);
	}

	u16s(index: number): Uint16Array {
		const { count, start } = this.vector(index);
		return copyLe(this.bytes, start, count, 2, (v, o) => v.getUint16(o, true));
	}

	u32s(index: number): Uint32Array {
		const { count, start } = this.vector(index);
		return copyLe(this.bytes, start, count, 4, (v, o) => v.getUint32(o, true));
	}

	tables(index: number): FbTable[] {
		const { count, start } = this.vector(index);
		const out: FbTable[] = [];
		for (let i = 0; i < count; i += 1) {
			const slot = start + i * 4;
			out.push(new FbTable(this.bytes, slot + this.view.getUint32(slot, true)));
		}
		return out;
	}

	strings(index: number): string[] {
		const { count, start } = this.vector(index);
		const out: string[] = [];
		for (let i = 0; i < count; i += 1) {
			const slot = start + i * 4;
			out.push(readString(this.bytes, slot + this.view.getUint32(slot, true)));
		}
		return out;
	}

	/** Inline structs of `size` bytes, each read by `read(view, offset)`. */
	structs<T>(
		index: number,
		size: number,
		read: (view: DataView, offset: number) => T
	): T[] {
		const { count, start } = this.vector(index);
		const out: T[] = [];
		for (let i = 0; i < count; i += 1) {
			out.push(read(this.view, start + i * size));
		}
		return out;
	}
}

function readString(bytes: Uint8Array, at: number): string {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const length = view.getUint32(at, true);
	return new TextDecoder().decode(bytes.subarray(at + 4, at + 4 + length));
}

function copyLe<T extends Uint16Array | Uint32Array>(
	bytes: Uint8Array,
	start: number,
	count: number,
	size: 2 | 4,
	read: (view: DataView, offset: number) => number
): T {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const out = (
		size === 2 ? new Uint16Array(count) : new Uint32Array(count)
	) as T;
	for (let i = 0; i < count; i += 1) {
		out[i] = read(view, start + i * size);
	}
	return out;
}

/** Root table of a FlatBuffer that starts at `start` (no size prefix). */
export function rootTable(bytes: Uint8Array, start = 0): FbTable {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	return new FbTable(bytes, start + view.getUint32(start, true));
}

/**
 * A size-prefixed FlatBuffer at `at`: its root table and the position right
 * after it.
 */
export function sizePrefixed(
	bytes: Uint8Array,
	at: number
): { end: number; root: FbTable } {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const size = view.getUint32(at, true);
	return { end: at + 4 + size, root: rootTable(bytes, at + 4) };
}

/** Zstandard frame magic, 28 B5 2F FD. */
export const isZstd = (bytes: Uint8Array, at = 0): boolean =>
	bytes[at] === 0x28 &&
	bytes[at + 1] === 0xb5 &&
	bytes[at + 2] === 0x2f &&
	bytes[at + 3] === 0xfd;
