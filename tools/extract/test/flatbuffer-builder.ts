/**
 * Tiny FlatBuffers writer for hand-made test fixtures. Every table is written
 * as vtable, then table, then its children, so all offsets point forward the
 * way readers expect. Scalars take a 4-byte slot each (u8 and u16 are read
 * from the start of the slot, little endian).
 */

export type FbField =
	| { type: "u8" | "u16" | "u32" | "i32"; value: number }
	| { type: "table"; value: FbSpec }
	| { type: "string"; value: string }
	| { type: "strings"; value: string[] }
	| { type: "tables"; value: FbSpec[] }
	/** Vector of `count` elements given as raw bytes (ubyte, ushort, uint or structs). */
	| { count: number; type: "vector"; value: Uint8Array };

/** Field index to value; missing indexes are absent fields. */
export type FbSpec = (FbField | undefined)[];

class Out {
	bytes: number[] = [];
	get pos(): number {
		return this.bytes.length;
	}
	u16(v: number): void {
		this.bytes.push(v & 0xff, (v >>> 8) & 0xff);
	}
	u32(v: number): void {
		this.bytes.push(
			v & 0xff,
			(v >>> 8) & 0xff,
			(v >>> 16) & 0xff,
			(v >>> 24) & 0xff
		);
	}
	patch32(at: number, v: number): void {
		this.bytes[at] = v & 0xff;
		this.bytes[at + 1] = (v >>> 8) & 0xff;
		this.bytes[at + 2] = (v >>> 16) & 0xff;
		this.bytes[at + 3] = (v >>> 24) & 0xff;
	}
	raw(data: Uint8Array | number[]): void {
		for (const b of data) {
			this.bytes.push(b);
		}
	}
}

const SCALARS = new Set(["u8", "u16", "u32", "i32"]);

function writeString(out: Out, text: string): number {
	const at = out.pos;
	const data = new TextEncoder().encode(text);
	out.u32(data.length);
	out.raw(data);
	out.raw([0]);
	return at;
}

function writeChild(out: Out, field: FbField): number {
	switch (field.type) {
		case "table":
			return writeTable(out, field.value);
		case "string":
			return writeString(out, field.value);
		case "vector": {
			const at = out.pos;
			out.u32(field.count);
			out.raw(field.value);
			return at;
		}
		case "strings":
		case "tables": {
			const at = out.pos;
			out.u32(field.value.length);
			const slots = field.value.map(() => {
				const slot = out.pos;
				out.u32(0);
				return slot;
			});
			field.value.forEach((item, i) => {
				const target =
					field.type === "strings"
						? writeString(out, item as string)
						: writeTable(out, item as FbSpec);
				out.patch32(slots[i] as number, target - (slots[i] as number));
			});
			return at;
		}
		default:
			throw new Error(`${field.type} is not a child object`);
	}
}

function writeTable(out: Out, spec: FbSpec): number {
	const vtable = out.pos;
	out.u16(4 + spec.length * 2);
	out.u16(4 + spec.length * 4);
	/* Plain index loops: specs are sparse arrays and forEach skips holes. */
	for (let i = 0; i < spec.length; i += 1) {
		out.u16(spec[i] ? 4 + i * 4 : 0);
	}
	const table = out.pos;
	out.u32(table - vtable);
	const pending: [number, FbField][] = [];
	for (const field of spec) {
		const slot = out.pos;
		if (field && SCALARS.has(field.type)) {
			out.u32((field as { value: number }).value >>> 0);
		} else {
			out.u32(0);
			if (field) {
				pending.push([slot, field]);
			}
		}
	}
	for (const [slot, field] of pending) {
		out.patch32(slot, writeChild(out, field) - slot);
	}
	return table;
}

/** A FlatBuffer: root offset, then the root table. */
export function buildFlatBuffer(root: FbSpec, identifier?: string): Uint8Array {
	const out = new Out();
	out.u32(0);
	if (identifier) {
		out.raw(new TextEncoder().encode(identifier));
	}
	out.patch32(0, writeTable(out, root));
	return new Uint8Array(out.bytes);
}

/** The same FlatBuffer with a u32 size prefix. */
export function sizePrefixedBuffer(
	root: FbSpec,
	identifier?: string
): Uint8Array {
	const body = buildFlatBuffer(root, identifier);
	const out = new Uint8Array(4 + body.length);
	new DataView(out.buffer).setUint32(0, body.length, true);
	out.set(body, 4);
	return out;
}

/** Little-endian bytes of numbers, for vectors and structs. */
export function le(
	kind: "f32" | "i16" | "u16" | "u32" | "u8",
	values: number[]
): Uint8Array {
	const size = { f32: 4, i16: 2, u8: 1, u16: 2, u32: 4 }[kind];
	const bytes = new Uint8Array(values.length * size);
	const view = new DataView(bytes.buffer);
	values.forEach((value, i) => {
		const at = i * size;
		if (kind === "f32") {
			view.setFloat32(at, value, true);
		} else if (kind === "i16") {
			view.setInt16(at, value, true);
		} else if (kind === "u16") {
			view.setUint16(at, value, true);
		} else if (kind === "u32") {
			view.setUint32(at, value, true);
		} else {
			view.setUint8(at, value);
		}
	});
	return bytes;
}

export const concat = (...parts: Uint8Array[]): Uint8Array => {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let at = 0;
	for (const part of parts) {
		out.set(part, at);
		at += part.length;
	}
	return out;
};
