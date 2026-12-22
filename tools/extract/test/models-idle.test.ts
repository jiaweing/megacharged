import { describe, expect, test } from "bun:test";
import { Document, type Node } from "@gltf-transform/core";

import { dropBuried } from "../src/models/buried";
import { addIdle } from "../src/models/idle";

/*
 * The pose of the idle clip: joints it holds still are part of it, and what
 * it keeps under the ground for its whole length is left out. The places are
 * those of 14.4.0 (the Groundskeeper's hammer and pot, the fish of Luna's
 * cat), the meshes a triangle each.
 */

type Vec3 = [number, number, number];

const nodeNamed = (doc: Document, name: string): Node => {
	const found = doc
		.getRoot()
		.listNodes()
		.find((node) => node.getName() === name);
	if (!found) {
		throw new Error(`no node ${name}`);
	}
	return found;
};

/** A document with one node per entry, all in the scene. */
function skeleton(places: Record<string, Vec3>): Document {
	const doc = new Document();
	doc.createBuffer();
	const scene = doc.createScene();
	for (const [name, place] of Object.entries(places)) {
		scene.addChild(doc.createNode(name).setTranslation(place));
	}
	return doc;
}

/** A clip that moves one joint through `keys` (one per second). */
function move(doc: Document, name: string, keys: Vec3[]): void {
	const sampler = doc
		.createAnimationSampler()
		.setInput(
			doc.createAccessor().setArray(new Float32Array(keys.map((_, i) => i)))
		)
		.setOutput(
			doc
				.createAccessor()
				.setType("VEC3")
				.setArray(new Float32Array(keys.flat()))
		);
	doc
		.createAnimation("clip")
		.addSampler(sampler)
		.addChannel(
			doc
				.createAnimationChannel()
				.setTargetNode(nodeNamed(doc, name))
				.setTargetPath("translation")
				.setSampler(sampler)
		);
}

/** A small triangle around a joint's origin, skinned to it; its own mesh node. */
function skinned(doc: Document, joint: string, name: string): Node {
	// The vertices no index uses stand far above the ground: the game's
	// meshes share one vertex buffer.
	const positions = new Float32Array([
		0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 900, 0, 0, 900,
	]);
	const primitive = doc
		.createPrimitive()
		.setIndices(doc.createAccessor().setArray(new Uint16Array([0, 1, 2])))
		.setAttribute(
			"POSITION",
			doc.createAccessor().setType("VEC3").setArray(positions)
		)
		.setAttribute(
			"JOINTS_0",
			doc.createAccessor().setType("VEC4").setArray(new Uint8Array(20))
		)
		.setAttribute(
			"WEIGHTS_0",
			doc
				.createAccessor()
				.setType("VEC4")
				.setArray(
					new Float32Array(Array.from({ length: 5 }, () => [1, 0, 0, 0]).flat())
				)
		);
	const node = doc
		.createNode(name)
		.setMesh(doc.createMesh(name).addPrimitive(primitive))
		.setSkin(doc.createSkin().addJoint(nodeNamed(doc, joint)));
	doc.getRoot().listScenes()[0]?.addChild(node);
	return node;
}

describe("addIdle", () => {
	test("a joint the clip holds still takes the clip's place, size and turn", () => {
		const rig = skeleton({ body: [0, 0, 10], weapon_s: [-9, 14, 60] });
		const clip = skeleton({ body: [0, 0, 10], weapon_s: [-1.5, 13.9, 0] });
		nodeNamed(clip, "weapon_s")
			.setScale([0.01, 0.01, 0.01])
			.setRotation([0, 0, 0, 32_767]);
		move(clip, "body", [
			[0, 0, 10],
			[0, 0, 12],
		]);
		expect(addIdle(rig, clip)).toBe(true);
		const hammer = nodeNamed(rig, "weapon_s");
		expect(hammer.getScale()).toEqual([0.01, 0.01, 0.01]);
		expect(hammer.getTranslation()).toEqual([-1.5, 13.9, 0]);
		expect(hammer.getRotation()).toEqual([0, 0, 0, 1]);
	});

	test("a skinned mesh's own node and a joint the clip lacks stay as they are", () => {
		const rig = skeleton({ antenna: [3, 0, 0], body: [0, 0, 10] });
		skinned(rig, "body", "body_geo").setTranslation([1, 2, 3]);
		const clip = skeleton({ body: [0, 0, 10], body_geo: [7, 7, 7] });
		move(clip, "body", [[0, 0, 10]]);
		addIdle(rig, clip);
		expect(nodeNamed(rig, "body_geo").getTranslation()).toEqual([1, 2, 3]);
		expect(nodeNamed(rig, "antenna").getTranslation()).toEqual([3, 0, 0]);
	});

	test("a clip with none of the skin's joints is of another object and changes nothing", () => {
		const rig = skeleton({ body: [0, 0, 10], root: [0, 0, 1] });
		skinned(rig, "body", "body_geo");
		const clip = skeleton({ blade: [0, 0, 5], root: [0, 0, 1] });
		nodeNamed(clip, "root").setScale([0.05, 0.05, 0.05]);
		move(clip, "root", [
			[0, 0, 1],
			[0, 0, 9],
		]);
		expect(addIdle(rig, clip)).toBe(false);
		expect(nodeNamed(rig, "root").getScale()).toEqual([1, 1, 1]);
		expect(rig.getRoot().listAnimations()).toEqual([]);
	});

	test("one joint of the skin in the clip is enough", () => {
		const rig = skeleton({ body: [0, 0, 10], cape: [0, 0, 1] });
		skinned(rig, "body", "body_geo");
		skinned(rig, "cape", "cape_geo");
		const clip = skeleton({ body: [0, 0, 10] });
		move(clip, "body", [
			[0, 0, 10],
			[0, 0, 12],
		]);
		expect(addIdle(rig, clip)).toBe(true);
		expect(rig.getRoot().listAnimations()).toHaveLength(1);
	});
});

describe("dropBuried", () => {
	/** A cat above the ground with its fish under it. */
	const cat = (): Document => {
		const doc = skeleton({ fish_s: [0, 0, -8], root: [0, 0, 5] });
		skinned(doc, "root", "body_geo");
		skinned(doc, "fish_s", "fish_geo");
		return doc;
	};

	test("a prop under the ground for the whole clip is left out", () => {
		const doc = cat();
		move(doc, "fish_s", [
			[0, 0, -8],
			[0, 0, -7],
		]);
		expect(dropBuried(doc)).toEqual(["fish_geo"]);
		expect(nodeNamed(doc, "fish_geo").getMesh()).toBeNull();
		expect(nodeNamed(doc, "body_geo").getMesh()).not.toBeNull();
		// The pose the sampling leaves behind is the rig's own.
		expect(nodeNamed(doc, "fish_s").getTranslation()).toEqual([0, 0, -8]);
	});

	test("a prop the clip lifts above the ground stays", () => {
		const doc = cat();
		move(doc, "fish_s", [
			[0, 0, -8],
			[0, 0, 4],
			[0, 0, -8],
		]);
		expect(dropBuried(doc)).toEqual([]);
		expect(nodeNamed(doc, "fish_geo").getMesh()).not.toBeNull();
	});

	test("a model that is wholly under the ground keeps everything", () => {
		const doc = skeleton({ root: [0, 0, -20] });
		skinned(doc, "root", "mole_geo");
		expect(dropBuried(doc)).toEqual([]);
		expect(nodeNamed(doc, "mole_geo").getMesh()).not.toBeNull();
	});
});
