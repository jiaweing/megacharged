/**
 * Reads what the models step needs from a prefab (`sc3d/pf_*.scene_bin`):
 * the rig it draws and, per material, the texture graph outputs it puts in
 * the material's texture slots, and the animation set it plays. Everything
 * in a prefab points at other assets by 16 byte id; asset-ids.ts says which
 * ids are rigs, texture graphs and animation sets and where they are.
 *
 * The file is a binary scene whose full layout is not published. What this
 * reads was worked out from the 14.4.0 prefabs and is checked as it goes:
 * - The rig: the bytes BA 2E, a field of one byte (02, or 03 on the outfits
 *   pf_playerskin_field_warrior_a_01 and
 *   pf_w0014_medicine_ball_body_epic_01_a) or two (the first with its top
 *   bit set: D3 03 on the Pyro skins pf_flamethrower and
 *   pf_w0016_sparky_weapon_epic_01_a), then the id of a rig.
 * - The animation set: its id, somewhere after the rig (where depends on
 *   the fields before it). Any 16 bytes that are the id of an animation set
 *   are it; a prefab naming two different sets throws.
 * - Material settings: one block per group of materials, starting BB 2E.
 *   After one to four flag bytes come the material names (a count byte,
 *   then per name a big endian u32 length and the text; the name
 *   ":reserved:AllMaterial" means every material), then the block's
 *   settings, among them the ids of the texture graphs it uses, then the
 *   bytes 84 01 00 00 00 00 and four 16 byte texture slots. A slot holds the
 *   id of a texture graph output or zeros. The slots are, in order, the
 *   material's diffuseTex2D, emissionTex2D, utilTex2D and opacityTex2D.
 * Anything that does not read this way throws, so a prefab is never half
 * read.
 */

export const UUID_BYTES = 16;
const MAX_PREFAB_BYTES = 1_048_576;
const MAX_BLOCKS = 64;
const MAX_FLAG_BYTES = 4;
const MAX_NAMES = 32;
const MAX_NAME_BYTES = 128;
const MAX_SETTING_BYTES = 512;
const RIG_TAG = [0xba, 0x2e] as const;
const RIG_FIELDS: ReadonlySet<number> = new Set([0x02, 0x03]);
const MORE_BIT = 0x80;
const BLOCK_TAG = [0xbb, 0x2e] as const;
const SLOTS_TAG = [0x84, 0x01, 0x00, 0x00, 0x00, 0x00] as const;
const PRINTABLE = /^[\x21-\x7e]+$/;

/** Every material of the rig. */
export const ALL_MATERIALS = ":reserved:AllMaterial";

/** Texture slots of the game's material, in the prefab's slot order. */
export const PREFAB_SLOTS = [
	"diffuseTex2D",
	"emissionTex2D",
	"utilTex2D",
	"opacityTex2D",
] as const;
export type PrefabSlot = (typeof PREFAB_SLOTS)[number];

/** What an id is, by the game's asset list. */
export type IdKind = "animations" | "graph" | "rig" | undefined;

export interface PrefabMaterial {
	/** Texture graph ids the block names. */
	graphs: string[];
	/** Material names; ALL_MATERIALS for every material. */
	names: string[];
	/** Texture graph output id per slot that the block fills. */
	slots: Partial<Record<PrefabSlot, string>>;
}

export interface Prefab {
	/** Id of the animation set, when the prefab names one. */
	animations?: string;
	materials: PrefabMaterial[];
	/** Id of the rig, when the prefab draws one. */
	rig?: string;
}

export const idHex = (bytes: Uint8Array): string =>
	Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const startsWith = (
	bytes: Uint8Array,
	at: number,
	tag: readonly number[]
): boolean =>
	at >= 0 &&
	at + tag.length <= bytes.length &&
	tag.every((byte, k) => bytes[at + k] === byte);

function find(
	bytes: Uint8Array,
	tag: readonly number[],
	from: number,
	to = bytes.length
): number {
	for (let at = from; at + tag.length <= to; at += 1) {
		if (startsWith(bytes, at, tag)) {
			return at;
		}
	}
	return -1;
}

const idAt = (bytes: Uint8Array, at: number): string | undefined =>
	at + UUID_BYTES <= bytes.length
		? idHex(bytes.subarray(at, at + UUID_BYTES))
		: undefined;

const ZERO_ID = "0".repeat(UUID_BYTES * 2);

/** The names after a block's flag bytes, or undefined if they do not read. */
function readNames(
	bytes: Uint8Array,
	at: number
): { end: number; names: string[] } | undefined {
	const count = bytes[at];
	if (count === undefined || count > MAX_NAMES) {
		return;
	}
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const names: string[] = [];
	let pos = at + 1;
	for (let i = 0; i < count; i += 1) {
		if (pos + 4 > bytes.length) {
			return;
		}
		const length = view.getUint32(pos, false);
		if (
			length === 0 ||
			length > MAX_NAME_BYTES ||
			pos + 4 + length > bytes.length
		) {
			return;
		}
		const name = new TextDecoder().decode(
			bytes.subarray(pos + 4, pos + 4 + length)
		);
		if (!PRINTABLE.test(name)) {
			return;
		}
		names.push(name);
		pos += 4 + length;
	}
	return { end: pos, names };
}

/** Texture graph ids among a block's settings, in file order. */
function graphIds(
	bytes: Uint8Array,
	from: number,
	to: number,
	kindOf: (id: string) => IdKind
): string[] {
	const out: string[] = [];
	for (let at = from; at + UUID_BYTES <= to; ) {
		const id = idAt(bytes, at) as string;
		if (kindOf(id) === "graph") {
			if (!out.includes(id)) {
				out.push(id);
			}
			at += UUID_BYTES;
		} else {
			at += 1;
		}
	}
	return out;
}

function readBlock(
	bytes: Uint8Array,
	at: number,
	kindOf: (id: string) => IdKind
): { block: PrefabMaterial; end: number } {
	const body = at + BLOCK_TAG.length;
	let names: { end: number; names: string[] } | undefined;
	for (let flags = 1; flags <= MAX_FLAG_BYTES && !names; flags += 1) {
		names = readNames(bytes, body + flags);
	}
	if (!names) {
		throw new Error(`material block at ${at}: no material names`);
	}
	const slotsAt = find(
		bytes,
		SLOTS_TAG,
		names.end,
		Math.min(bytes.length, names.end + MAX_SETTING_BYTES)
	);
	if (slotsAt < 0) {
		throw new Error(`material block at ${at}: no texture slots`);
	}
	const first = slotsAt + SLOTS_TAG.length;
	const end = first + PREFAB_SLOTS.length * UUID_BYTES;
	if (end > bytes.length) {
		throw new Error(`material block at ${at}: texture slots run past the file`);
	}
	const slots: Partial<Record<PrefabSlot, string>> = {};
	for (const [index, slot] of PREFAB_SLOTS.entries()) {
		const id = idAt(bytes, first + index * UUID_BYTES) as string;
		if (id !== ZERO_ID) {
			slots[slot] = id;
		}
	}
	return {
		block: {
			graphs: graphIds(bytes, names.end, slotsAt, kindOf),
			names: names.names,
			slots,
		},
		end,
	};
}

/** Where the rig id starts after BA 2E: past its one or two byte field. */
function rigIdStart(bytes: Uint8Array, field: number): number | undefined {
	const first = bytes[field];
	if (first !== undefined && RIG_FIELDS.has(first)) {
		return field + 1;
	}
	const second = bytes[field + 1];
	if (
		first !== undefined &&
		second !== undefined &&
		first >= MORE_BIT &&
		second < MORE_BIT
	) {
		return field + 2;
	}
}

/**
 * Reads a prefab. `kindOf` tells rig and texture graph ids apart (from the
 * game's asset list); the parser follows no id it does not know.
 */
export function readPrefab(
	bytes: Uint8Array,
	kindOf: (id: string) => IdKind
): Prefab {
	if (bytes.length > MAX_PREFAB_BYTES) {
		throw new Error(
			`prefab of ${bytes.length} bytes is over ${MAX_PREFAB_BYTES}`
		);
	}
	let rig: string | undefined;
	let pos = 0;
	for (
		let at = find(bytes, RIG_TAG, 0);
		at >= 0 && !rig;
		at = find(bytes, RIG_TAG, at + 1)
	) {
		const start = rigIdStart(bytes, at + RIG_TAG.length);
		const id = start === undefined ? undefined : idAt(bytes, start);
		if (start !== undefined && id && kindOf(id) === "rig") {
			rig = id;
			pos = start + UUID_BYTES;
		}
	}
	const materials: PrefabMaterial[] = [];
	for (
		let at = find(bytes, BLOCK_TAG, pos);
		at >= 0;
		at = find(bytes, BLOCK_TAG, pos)
	) {
		if (materials.length === MAX_BLOCKS) {
			throw new Error(`more than ${MAX_BLOCKS} material blocks`);
		}
		const { block, end } = readBlock(bytes, at, kindOf);
		materials.push(block);
		pos = end;
	}
	const animations = animationSet(bytes, kindOf);
	return {
		...(animations ? { animations } : {}),
		materials,
		...(rig ? { rig } : {}),
	};
}

/** The one animation set the prefab names, if any. */
function animationSet(
	bytes: Uint8Array,
	kindOf: (id: string) => IdKind
): string | undefined {
	let set: string | undefined;
	for (let at = 0; at + UUID_BYTES <= bytes.length; at += 1) {
		const id = idAt(bytes, at) as string;
		if (kindOf(id) !== "animations") {
			continue;
		}
		if (set && set !== id) {
			throw new Error(`two animation sets, ${set} and ${id}`);
		}
		set = id;
		at += UUID_BYTES - 1;
	}
	return set;
}
