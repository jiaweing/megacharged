import type { Accessor, Document, Node } from "@gltf-transform/core";

/**
 * The idle clip of a model: its channels and its still joints copied onto
 * the rig.
 *
 * A clip file carries the whole skeleton. A joint the clip moves has
 * channels; a joint it holds still has none, only its place in the clip's
 * own copy of the node. Those still places are part of the pose: it is how
 * the game puts away what a pose does not use. The rig's own rest pose has
 * every tool laid out to be seen (the Groundskeeper's hammer and pot beside
 * and above him); his idle clip shrinks both joints to a hundredth inside
 * his body, with no channel saying so.
 */

const copyAccessor = (doc: Document, from: Accessor): Accessor =>
	doc
		.createAccessor(from.getName())
		.setType(from.getType())
		.setArray(from.getArray()?.slice() ?? null)
		.setBuffer(doc.getRoot().listBuffers()[0] ?? doc.createBuffer());

/**
 * The decoder leaves a node's constant rotation in its stored int16 form
 * (w = 32767 for "no rotation"); every key is scaled back to unit length.
 */
function normalizeQuaternions(accessor: Accessor): void {
	const array = accessor.getArray();
	if (!array) {
		return;
	}
	for (let i = 0; i + 3 < array.length; i += 4) {
		const length = Math.hypot(
			array[i] as number,
			array[i + 1] as number,
			array[i + 2] as number,
			array[i + 3] as number
		);
		if (length > 0) {
			for (let k = 0; k < 4; k += 1) {
				array[i + k] = (array[i + k] as number) / length;
			}
		}
	}
}

const unitRotation = (
	rotation: [number, number, number, number]
): [number, number, number, number] => {
	const length = Math.hypot(...rotation);
	return length > 0
		? (rotation.map((value) => value / length) as typeof rotation)
		: [0, 0, 0, 1];
};

/**
 * Puts every joint the clip holds still where the clip has it. A skinned
 * mesh's own node is left alone: only its joints place it.
 */
function holdStill(nodes: Map<string, Node>, clip: Document): void {
	const moved = new Map<Node, Set<string>>();
	for (const animation of clip.getRoot().listAnimations()) {
		for (const channel of animation.listChannels()) {
			const node = channel.getTargetNode();
			const path = channel.getTargetPath();
			if (node && path) {
				moved.set(node, (moved.get(node) ?? new Set()).add(path));
			}
		}
	}
	for (const from of clip.getRoot().listNodes()) {
		const to = nodes.get(from.getName());
		if (!to || to.getSkin()) {
			continue;
		}
		const paths = moved.get(from);
		if (!paths?.has("translation")) {
			to.setTranslation(from.getTranslation());
		}
		if (!paths?.has("rotation")) {
			to.setRotation(unitRotation(from.getRotation()));
		}
		if (!paths?.has("scale")) {
			to.setScale(from.getScale());
		}
	}
}

/**
 * Whether the clip is of another object: none of the joints that shape the
 * rig's meshes is in it. A prefab's animation set can name such a clip as its
 * idle: the practice dummy's set is that of a sword, the pet mine's names the
 * clip of another mine, whose outer nodes alone match by name and would
 * shrink the pet to a centimetre.
 */
function isOfAnotherObject(doc: Document, clip: Document): boolean {
	const joints = doc
		.getRoot()
		.listSkins()
		.flatMap((skin) => skin.listJoints());
	const inClip = new Set(
		clip
			.getRoot()
			.listNodes()
			.map((node) => node.getName())
	);
	return (
		joints.length > 0 && !joints.some((joint) => inClip.has(joint.getName()))
	);
}

/**
 * Poses the rig as the clip does, matched by node name (the clip files carry
 * the same skeleton): still joints are placed, moving ones get the clip's
 * channels. A clip of another object leaves the rig as it is. Returns whether
 * any channel was added.
 */
export function addIdle(doc: Document, clip: Document): boolean {
	if (isOfAnotherObject(doc, clip)) {
		return false;
	}
	const nodes = new Map(
		doc
			.getRoot()
			.listNodes()
			.map((node) => [node.getName(), node])
	);
	holdStill(nodes, clip);
	const animation = doc.createAnimation("idle");
	let channels = 0;
	for (const source of clip.getRoot().listAnimations()) {
		for (const channel of source.listChannels()) {
			const target = nodes.get(channel.getTargetNode()?.getName() ?? "");
			const sampler = channel.getSampler();
			const input = sampler?.getInput();
			const output = sampler?.getOutput();
			const path = channel.getTargetPath();
			if (!(target && sampler && input && output && path)) {
				continue;
			}
			const values = copyAccessor(doc, output);
			if (path === "rotation") {
				normalizeQuaternions(values);
			}
			const copy = doc
				.createAnimationSampler()
				.setInput(copyAccessor(doc, input))
				.setOutput(values)
				.setInterpolation(sampler.getInterpolation());
			animation.addSampler(copy);
			animation.addChannel(
				doc
					.createAnimationChannel()
					.setTargetNode(target)
					.setTargetPath(path)
					.setSampler(copy)
			);
			channels += 1;
		}
	}
	if (channels === 0) {
		animation.dispose();
	}
	return channels > 0;
}
