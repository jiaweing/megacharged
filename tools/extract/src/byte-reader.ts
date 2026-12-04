/**
 * Sequential reader for Supercell binary data.
 *
 * VInt layout (first byte): bit 7 continues, bit 6 is the sign, bits 0-5 hold
 * the lowest six value bits. Each following byte adds seven bits, bit 7 again
 * meaning "more bytes follow".
 */
export class ByteReader {
	readonly bytes: Uint8Array;
	offset: number;

	constructor(bytes: Uint8Array, offset = 0) {
		this.bytes = bytes;
		this.offset = offset;
	}

	get remaining(): number {
		return this.bytes.length - this.offset;
	}

	private need(count: number): void {
		if (this.offset + count > this.bytes.length) {
			throw new RangeError(
				`read of ${count} bytes at ${this.offset} passes the end (${this.bytes.length})`
			);
		}
	}

	u8(): number {
		this.need(1);
		const value = this.bytes[this.offset] as number;
		this.offset += 1;
		return value;
	}

	vint(): number {
		const first = this.u8();
		const negative = (first & 0x40) !== 0;
		let value = first & 0x3f;
		let shift = 6;
		let current = first;
		while (current & 0x80) {
			current = this.u8();
			value += (current & 0x7f) * 2 ** shift;
			shift += 7;
		}
		return negative ? -value : value;
	}

	i32be(): number {
		this.need(4);
		const b = this.bytes;
		const o = this.offset;
		this.offset += 4;
		return (
			((b[o] as number) << 24) |
			((b[o + 1] as number) << 16) |
			((b[o + 2] as number) << 8) |
			(b[o + 3] as number)
		);
	}

	/** String with a big-endian 32-bit length prefix. */
	string(): string {
		const length = this.i32be();
		if (length < 0) {
			return "";
		}
		this.need(length);
		const text = new TextDecoder().decode(
			this.bytes.subarray(this.offset, this.offset + length)
		);
		this.offset += length;
		return text;
	}

	slice(count: number): Uint8Array {
		this.need(count);
		const part = this.bytes.subarray(this.offset, this.offset + count);
		this.offset += count;
		return part;
	}
}

export const readU16le = (b: Uint8Array, o: number): number =>
	(b[o] as number) | ((b[o + 1] as number) << 8);

export const readU32le = (b: Uint8Array, o: number): number =>
	((b[o] as number) |
		((b[o + 1] as number) << 8) |
		((b[o + 2] as number) << 16) |
		((b[o + 3] as number) << 24)) >>>
	0;

export const readU64le = (b: Uint8Array, o: number): number =>
	readU32le(b, o) + readU32le(b, o + 4) * 2 ** 32;
