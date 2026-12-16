import type { ScMaterial } from "./materials";

/**
 * The glb container of a decoded rig (decoder.ts): its JSON chunk and binary
 * chunk, and a rewrite that puts every buffer view on a 4-byte boundary and
 * gives every place in a skin's joint list a node of its own.
 */

interface GlbParts {
	bin: Uint8Array;
	json: {
		accessors?: {
			bufferView?: number;
			componentType: number;
			count: number;
			type: string;
		}[];
		bufferViews?: {
			buffer?: number;
			byteLength: number;
			byteOffset?: number;
		}[];
		buffers?: { byteLength: number }[];
		materials?: ScMaterial[];
		nodes?: { children?: number[]; name?: string }[];
		skins?: { joints: number[] }[];
	};
}

const GLB_HEADER = 12;
const CHUNK_HEADER = 8;
const ALIGN = 4;
const JSON_CHUNK = 0x4e_4f_53_4a;
const BIN_CHUNK = 0x00_4e_49_42;
const padded = (length: number) => Math.ceil(length / ALIGN) * ALIGN;
const COMPONENTS: Record<string, number> = {
	MAT4: 16,
	SCALAR: 1,
	VEC2: 2,
	VEC3: 3,
	VEC4: 4,
};
const COMPONENT_BYTES: Record<number, number> = {
	5120: 1,
	5121: 1,
	5122: 2,
	5123: 2,
	5125: 4,
	5126: 4,
};

function readGlb(bytes: Uint8Array): GlbParts {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const jsonLength = view.getUint32(GLB_HEADER, true);
	const jsonStart = GLB_HEADER + CHUNK_HEADER;
	const json = JSON.parse(
		new TextDecoder().decode(bytes.subarray(jsonStart, jsonStart + jsonLength))
	);
	const binAt = jsonStart + jsonLength;
	const binLength =
		binAt + CHUNK_HEADER <= bytes.length ? view.getUint32(binAt, true) : 0;
	const bin = bytes.subarray(
		binAt + CHUNK_HEADER,
		binAt + CHUNK_HEADER + binLength
	);
	return { bin, json };
}

/**
 * Some rigs list a joint twice in one skin, once for the body and once for
 * what it wears, at times with another bind pose (the Storm Meridian outfit,
 * the Merging Slime). Vertices name their joints by place in that list, but
 * glTF Transform keeps the joints as a set: a repeat is dropped, every later
 * joint moves up and the model folds in half. So each repeat becomes a new
 * node that sits on the joint and moves with it.
 */
function splitRepeatedJoints(json: GlbParts["json"]): void {
	const nodes = json.nodes ?? [];
	for (const skin of json.skins ?? []) {
		const seen = new Set<number>();
		skin.joints = skin.joints.map((joint) => {
			const node = nodes[joint];
			if (!(node && seen.has(joint))) {
				seen.add(joint);
				return joint;
			}
			const twin = nodes.length;
			nodes.push({ name: `${node.name ?? joint}_twin_${twin}` });
			node.children = [...(node.children ?? []), twin];
			return twin;
		});
	}
}

/**
 * The decoder packs buffer views back to back, so a view of floats can start
 * at an odd byte, which glTF does not allow and loaders refuse. Copies every
 * view to a 4-byte boundary and writes the glb again, with no joint twice in
 * a skin (splitRepeatedJoints).
 */
export function alignGlb(bytes: Uint8Array): Uint8Array {
	const { bin, json } = readGlb(bytes);
	splitRepeatedJoints(json);
	json.bufferViews ??= [];
	const views = json.bufferViews;
	// Accessors the decoder left without data (all zeros) get a zero view.
	for (const accessor of json.accessors ?? []) {
		if (accessor.bufferView === undefined || !views[accessor.bufferView]) {
			accessor.bufferView = views.length;
			views.push({
				buffer: 0,
				byteLength:
					accessor.count *
					(COMPONENTS[accessor.type] ?? 1) *
					(COMPONENT_BYTES[accessor.componentType] ?? 4),
				byteOffset: bin.length + 1,
			});
		}
	}
	const total = views.reduce((sum, v) => sum + padded(v.byteLength), 0);
	const out = new Uint8Array(total);
	let at = 0;
	for (const view of views) {
		const start = view.byteOffset ?? 0;
		out.set(bin.subarray(start, start + view.byteLength), at);
		view.byteOffset = at;
		at += padded(view.byteLength);
	}
	json.buffers = [{ byteLength: total }];
	const text = new TextEncoder().encode(JSON.stringify(json));
	const jsonPadded = padded(text.length);
	const length = GLB_HEADER + CHUNK_HEADER * 2 + jsonPadded + total;
	const glb = new Uint8Array(length);
	const view = new DataView(glb.buffer);
	view.setUint32(0, 0x46_54_6c_67, true);
	view.setUint32(4, 2, true);
	view.setUint32(8, length, true);
	view.setUint32(GLB_HEADER, jsonPadded, true);
	view.setUint32(GLB_HEADER + 4, JSON_CHUNK, true);
	glb.fill(
		0x20,
		GLB_HEADER + CHUNK_HEADER,
		GLB_HEADER + CHUNK_HEADER + jsonPadded
	);
	glb.set(text, GLB_HEADER + CHUNK_HEADER);
	const binHeader = GLB_HEADER + CHUNK_HEADER + jsonPadded;
	view.setUint32(binHeader, total, true);
	view.setUint32(binHeader + 4, BIN_CHUNK, true);
	glb.set(out, binHeader + CHUNK_HEADER);
	return glb;
}

/** The JSON chunk of a glb. */
export const glbJson = (bytes: Uint8Array): GlbParts["json"] =>
	readGlb(bytes).json;
