import type { Accessor, Document } from "@gltf-transform/core";

/** The idle clip of a model: its channels copied onto the rig. */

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

/**
 * Adds the clip's channels to the rig, matched by node name (the clip files
 * carry the same skeleton). Returns whether any channel was added.
 */
export function addIdle(doc: Document, clip: Document): boolean {
	const nodes = new Map(
		doc
			.getRoot()
			.listNodes()
			.map((node) => [node.getName(), node])
	);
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
