import { describe, expect, test } from "bun:test";
import { Document } from "@gltf-transform/core";

import { makeYUp } from "../src/models/convert";

/* Gear that lies on its side in the game is turned to face the site's camera. */

const sceneWith = () => {
	const doc = new Document();
	const scene = doc.createScene();
	scene.addChild(doc.createNode("rig").setTranslation([0, 0, 1]));
	return { doc, scene };
};

/** World position of the rig's origin. */
const rigAt = (doc: Document): number[] => {
	const rig = doc
		.getRoot()
		.listNodes()
		.find((node) => node.getName() === "rig");
	// + 0 turns a -0 into 0.
	return (rig?.getWorldTranslation() ?? []).map(
		(value) => Math.round(value * 1e6) / 1e6 + 0
	);
};

describe("makeYUp", () => {
	test("stands the game's Z up model up in Y, with no turn by default", () => {
		const { doc, scene } = sceneWith();
		makeYUp(doc);
		expect(scene.listChildren().map((node) => node.getName())).toEqual([
			"upright",
		]);
		expect(rigAt(doc)).toEqual([0, 1, 0]);
	});

	test("a quarter turn goes about the up axis, counterclockwise seen from above", () => {
		const { doc, scene } = sceneWith();
		scene.listChildren()[0]?.setTranslation([1, 0, 0]);
		makeYUp(doc, 1);
		expect(scene.listChildren().map((node) => node.getName())).toEqual([
			"turn",
		]);
		// Game +X is +X once upright; a quarter turn about +Y takes it to -Z.
		expect(rigAt(doc)).toEqual([0, 0, -1]);
	});

	test("a turn keeps the model standing", () => {
		const { doc } = sceneWith();
		makeYUp(doc, -1);
		expect(rigAt(doc)).toEqual([0, 1, 0]);
	});
});
