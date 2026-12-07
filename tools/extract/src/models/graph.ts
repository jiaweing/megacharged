import { type FbTable, sizePrefixed } from "../art/flatbuffer";
import { idHex } from "./prefab";

/**
 * Texture graphs (.tgbin) hold the finished textures of a prefab variant: the
 * rig's own base colour is a grey shading map that the game tints per
 * variant, and the graph carries the tinted result. A prefab puts a graph's
 * outputs into its materials' texture slots by output id (prefab.ts).
 *
 * Layout (read from the 14.4.0 files and checked as it goes): a u32 size,
 * then a FlatBuffer whose root table has the outputs at field 1. An output
 * is a table: name at field 0 ("texture0", "texture1", ...), id at field 1
 * (a 16 byte struct of two little endian u64, high half second) and its
 * stored textures at field 3 (tables: field 0 a hash, field 1 the byte
 * offset after the FlatBuffer). Each texture is a whole .sctx file that runs
 * to the next texture or the end of the file.
 */

const MAX_OUTPUTS = 64;
const MAX_STORED = 8;
const MAX_NAME = 64;
const ID_BYTES = 16;
const HALF = 8;
const OUTPUTS_FIELD = 1;
const NAME_FIELD = 0;
const ID_FIELD = 1;
const STORED_FIELD = 3;
const OFFSET_FIELD = 1;
const SCTX_ID = [0x53, 0x43, 0x54, 0x58] as const;
/** Where an .sctx file carries its identifier: after the size and the root offset. */
const SCTX_ID_AT = 8;

export interface GraphOutput {
	/** 32 lowercase hex digits, the form prefab.ts reads. */
	id: string;
	name: string;
	/** The output's .sctx file. */
	texture: Uint8Array;
}

const isSctx = (bytes: Uint8Array, at: number): boolean =>
	SCTX_ID.every((byte, k) => bytes[at + SCTX_ID_AT + k] === byte);

/** A vector of tables whose length is checked before it is walked. */
function cappedTables(
	table: FbTable,
	field: number,
	max: number,
	what: string
): FbTable[] {
	const { count } = table.vector(field);
	if (count > max) {
		throw new Error(`texture graph with ${count} ${what}, over ${max}`);
	}
	return table.tables(field);
}

/** Every output of a texture graph with its texture; throws on a bad file. */
export function readGraph(bytes: Uint8Array): GraphOutput[] {
	const { end: dataStart, root } = sizePrefixed(bytes, 0);
	if (dataStart > bytes.length) {
		throw new Error("texture graph header runs past the file");
	}
	const found = cappedTables(root, OUTPUTS_FIELD, MAX_OUTPUTS, "outputs").map(
		(output) => {
			const name = output.string(NAME_FIELD) ?? "";
			if (name.length > MAX_NAME) {
				throw new Error("texture graph output name too long");
			}
			const raw = output.struct(ID_FIELD, ID_BYTES);
			if (!raw) {
				throw new Error(`texture graph output ${name} has no id`);
			}
			const id = idHex(raw.subarray(HALF)) + idHex(raw.subarray(0, HALF));
			const [first] = cappedTables(
				output,
				STORED_FIELD,
				MAX_STORED,
				`textures of ${name}`
			);
			if (!first) {
				throw new Error(`texture graph output ${name} stores no texture`);
			}
			const offset = dataStart + first.u32(OFFSET_FIELD);
			if (offset >= bytes.length || !isSctx(bytes, offset)) {
				throw new Error(
					`texture graph output ${name} does not point at an .sctx file`
				);
			}
			return { id, name, offset };
		}
	);
	const starts = [...new Set(found.map((output) => output.offset))].sort(
		(a, b) => a - b
	);
	return found.map(({ id, name, offset }) => ({
		id,
		name,
		texture: bytes.subarray(
			offset,
			starts.find((start) => start > offset) ?? bytes.length
		),
	}));
}
