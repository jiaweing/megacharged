/**
 * LZMA ("LZMA alone") decoder following the reference LzmaSpec decoder.
 * The whole output is kept in memory, so the output buffer is the dictionary.
 */

const TOP = 2 ** 24;
const PROB_INIT = 1024;
const MOVE_BITS = 5;
const MODEL_BITS = 11;
const BIT_MODEL_TOTAL = 1 << MODEL_BITS;
const STATES = 12;
const POS_BITS_MAX = 4;
const LEN_TO_POS_STATES = 4;
const POS_SLOT_BITS = 6;
const END_POS_MODEL_INDEX = 14;
const FULL_DISTANCES = 128;
const ALIGN_BITS = 4;
const MATCH_MIN_LEN = 2;
const END_MARKER_DISTANCE = 0xff_ff_ff_ff;

const probs = (count: number): Uint16Array =>
	new Uint16Array(count).fill(PROB_INIT);

class RangeDecoder {
	private readonly input: Uint8Array;
	private position: number;
	private range = 0xff_ff_ff_ff;
	private code = 0;

	constructor(input: Uint8Array, start: number) {
		this.input = input;
		this.position = start + 1;
		for (let i = 0; i < 4; i += 1) {
			this.code = (this.code * 256 + this.nextByte()) >>> 0;
		}
	}

	private nextByte(): number {
		if (this.position >= this.input.length) {
			throw new RangeError("lzma input ended early");
		}
		const value = this.input[this.position] as number;
		this.position += 1;
		return value;
	}

	private normalize(): void {
		if (this.range < TOP) {
			this.range = (this.range * 256) >>> 0;
			this.code = ((this.code * 256) >>> 0) + this.nextByte();
			this.code >>>= 0;
		}
	}

	bit(table: Uint16Array, index: number): number {
		const prob = table[index] as number;
		const bound = (this.range >>> MODEL_BITS) * prob;
		let result: number;
		if (this.code < bound) {
			table[index] = prob + ((BIT_MODEL_TOTAL - prob) >>> MOVE_BITS);
			this.range = bound >>> 0;
			result = 0;
		} else {
			table[index] = prob - (prob >>> MOVE_BITS);
			this.code = (this.code - bound) >>> 0;
			this.range = (this.range - bound) >>> 0;
			result = 1;
		}
		this.normalize();
		return result;
	}

	directBits(count: number): number {
		let result = 0;
		for (let i = 0; i < count; i += 1) {
			this.range >>>= 1;
			let bit = 0;
			if (this.code >= this.range) {
				this.code = (this.code - this.range) >>> 0;
				bit = 1;
			}
			result = ((result << 1) | bit) >>> 0;
			this.normalize();
		}
		return result;
	}

	bitTree(table: Uint16Array, offset: number, bits: number): number {
		let m = 1;
		for (let i = 0; i < bits; i += 1) {
			m = (m << 1) + this.bit(table, offset + m);
		}
		return m - (1 << bits);
	}

	bitTreeReverse(table: Uint16Array, offset: number, bits: number): number {
		let m = 1;
		let symbol = 0;
		for (let i = 0; i < bits; i += 1) {
			const bit = this.bit(table, offset + m);
			m = (m << 1) + bit;
			symbol |= bit << i;
		}
		return symbol;
	}
}

class LenDecoder {
	private readonly choice = probs(2);
	private readonly low = probs((1 << POS_BITS_MAX) << 3);
	private readonly mid = probs((1 << POS_BITS_MAX) << 3);
	private readonly high = probs(256);

	decode(rc: RangeDecoder, posState: number): number {
		if (rc.bit(this.choice, 0) === 0) {
			return rc.bitTree(this.low, posState << 3, 3);
		}
		if (rc.bit(this.choice, 1) === 0) {
			return 8 + rc.bitTree(this.mid, posState << 3, 3);
		}
		return 16 + rc.bitTree(this.high, 0, 8);
	}
}

const nextLiteralState = (state: number): number => {
	if (state < 4) {
		return 0;
	}
	return state < 10 ? state - 3 : state - 6;
};

interface Props {
	lc: number;
	lp: number;
	pb: number;
}

const parseProps = (byte: number): Props => {
	if (byte >= 9 * 5 * 5) {
		throw new Error("invalid lzma properties byte");
	}
	return {
		lc: byte % 9,
		lp: Math.floor(byte / 9) % 5,
		pb: Math.floor(byte / 45),
	};
};

/** Decoder state of one LZMA stream; method names follow the LzmaSpec reference. */
class LzmaDecoder {
	private readonly out: Uint8Array;
	private readonly rc: RangeDecoder;
	private readonly lc: number;
	private readonly lpMask: number;
	private readonly pbMask: number;
	private readonly literal: Uint16Array;
	private readonly isMatch = probs(STATES << POS_BITS_MAX);
	private readonly isRep = probs(STATES);
	private readonly isRepG0 = probs(STATES);
	private readonly isRepG1 = probs(STATES);
	private readonly isRepG2 = probs(STATES);
	private readonly isRep0Long = probs(STATES << POS_BITS_MAX);
	private readonly posSlot = probs(LEN_TO_POS_STATES << POS_SLOT_BITS);
	private readonly posDecoders = probs(
		1 + FULL_DISTANCES - END_POS_MODEL_INDEX
	);
	private readonly align = probs(1 << ALIGN_BITS);
	private readonly lenDecoder = new LenDecoder();
	private readonly repLenDecoder = new LenDecoder();
	private pos = 0;
	private state = 0;
	private rep0 = 0;
	private rep1 = 0;
	private rep2 = 0;
	private rep3 = 0;

	constructor(props: Props, data: Uint8Array, outputSize: number) {
		this.out = new Uint8Array(outputSize);
		this.rc = new RangeDecoder(data, 0);
		this.lc = props.lc;
		this.lpMask = (1 << props.lp) - 1;
		this.pbMask = (1 << props.pb) - 1;
		this.literal = probs(0x3_00 << (props.lc + props.lp));
	}

	decode(): Uint8Array {
		const { out, rc } = this;
		while (this.pos < out.length) {
			const posState = this.pos & this.pbMask;
			if (rc.bit(this.isMatch, (this.state << POS_BITS_MAX) + posState) === 0) {
				this.decodeLiteral();
				this.state = nextLiteralState(this.state);
				continue;
			}
			const len =
				rc.bit(this.isRep, this.state) === 1
					? this.repMatch(posState)
					: this.simpleMatch(posState);
			if (len === undefined) {
				if (this.rep0 === END_MARKER_DISTANCE) {
					break;
				}
				continue;
			}
			this.copyMatch(len + MATCH_MIN_LEN);
		}
		return out;
	}

	private decodeLiteral(): void {
		const { out, pos, rc, literal } = this;
		const prevByte = pos > 0 ? (out[pos - 1] as number) : 0;
		const litState =
			((pos & this.lpMask) << this.lc) + (prevByte >>> (8 - this.lc));
		const base = 0x3_00 * litState;
		let symbol = 1;
		if (this.state >= 7) {
			let matchByte = out[pos - this.rep0 - 1] as number;
			while (symbol < 0x1_00) {
				const matchBit = (matchByte >>> 7) & 1;
				matchByte <<= 1;
				const bit = rc.bit(literal, base + ((1 + matchBit) << 8) + symbol);
				symbol = (symbol << 1) | bit;
				if (matchBit !== bit) {
					break;
				}
			}
		}
		while (symbol < 0x1_00) {
			symbol = (symbol << 1) | rc.bit(literal, base + symbol);
		}
		out[pos] = symbol - 0x1_00;
		this.pos += 1;
	}

	private decodeDistance(len: number): number {
		const { rc } = this;
		const lenState = Math.min(len, LEN_TO_POS_STATES - 1);
		const slot = rc.bitTree(
			this.posSlot,
			lenState << POS_SLOT_BITS,
			POS_SLOT_BITS
		);
		if (slot < 4) {
			return slot;
		}
		const directBits = (slot >>> 1) - 1;
		let dist = ((2 | (slot & 1)) << directBits) >>> 0;
		if (slot < END_POS_MODEL_INDEX) {
			return (
				dist + rc.bitTreeReverse(this.posDecoders, dist - slot, directBits)
			);
		}
		dist =
			(dist + rc.directBits(directBits - ALIGN_BITS) * 2 ** ALIGN_BITS) >>> 0;
		return (dist + rc.bitTreeReverse(this.align, 0, ALIGN_BITS)) >>> 0;
	}

	/** Match that reuses one of the last four distances; undefined after a one byte "short rep". */
	private repMatch(posState: number): number | undefined {
		const { rc, state } = this;
		if (this.pos === 0) {
			throw new Error("lzma rep match before any output");
		}
		if (rc.bit(this.isRepG0, state) === 0) {
			if (rc.bit(this.isRep0Long, (state << POS_BITS_MAX) + posState) === 0) {
				this.state = state < 7 ? 9 : 11;
				this.out[this.pos] = this.out[this.pos - this.rep0 - 1] as number;
				this.pos += 1;
				return;
			}
		} else {
			this.rotateReps();
		}
		this.state = state < 7 ? 8 : 11;
		return this.repLenDecoder.decode(rc, posState);
	}

	/** Moves rep1, rep2 or rep3 to the front of the distance history. */
	private rotateReps(): void {
		const { rc, state } = this;
		let dist: number;
		if (rc.bit(this.isRepG1, state) === 0) {
			dist = this.rep1;
		} else {
			if (rc.bit(this.isRepG2, state) === 0) {
				dist = this.rep2;
			} else {
				dist = this.rep3;
				this.rep3 = this.rep2;
			}
			this.rep2 = this.rep1;
		}
		this.rep1 = this.rep0;
		this.rep0 = dist;
	}

	/** Match with a new distance; undefined at the end marker. */
	private simpleMatch(posState: number): number | undefined {
		this.rep3 = this.rep2;
		this.rep2 = this.rep1;
		this.rep1 = this.rep0;
		const len = this.lenDecoder.decode(this.rc, posState);
		this.state = this.state < 7 ? 7 : 10;
		this.rep0 = this.decodeDistance(len);
		if (this.rep0 === END_MARKER_DISTANCE) {
			return;
		}
		if (this.rep0 >= this.pos) {
			throw new Error("lzma distance points before the start of the output");
		}
		return len;
	}

	private copyMatch(len: number): void {
		const { out } = this;
		const end = Math.min(this.pos + len, out.length);
		while (this.pos < end) {
			out[this.pos] = out[this.pos - this.rep0 - 1] as number;
			this.pos += 1;
		}
	}
}

/**
 * Decodes raw LZMA data. `data` starts at the range coder (after the 5 property
 * bytes and the size field), `outputSize` is the known unpacked size.
 */
export function decodeLzma(
	propsByte: number,
	data: Uint8Array,
	outputSize: number
): Uint8Array {
	return new LzmaDecoder(parseProps(propsByte), data, outputSize).decode();
}
