/// <reference types="bun" />
import { afterEach, describe, expect, spyOn, test } from "bun:test";

import { loadModel } from "./model-stage";

/** A model of one mesh whose one texture is not an image. */
const WITH_BROKEN_TEXTURE = {
	asset: { version: "2.0" },
	images: [{ uri: "data:image/png;base64,AAAA" }],
	materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
	meshes: [{ primitives: [{ attributes: {}, material: 0 }] }],
	nodes: [{ mesh: 0 }],
	scene: 0,
	scenes: [{ nodes: [0] }],
	textures: [{ source: 0 }],
};

const bytesOf = (model: unknown): ArrayBuffer =>
	new TextEncoder().encode(JSON.stringify(model)).buffer as ArrayBuffer;

describe("loadModel", () => {
	const bitmaps = Object.getOwnPropertyDescriptor(
		globalThis,
		"createImageBitmap"
	);
	const quiet = spyOn(console, "error").mockImplementation(() => undefined);

	afterEach(() => {
		if (bitmaps) {
			Object.defineProperty(globalThis, "createImageBitmap", bitmaps);
		} else {
			Reflect.deleteProperty(globalThis, "createImageBitmap");
		}
		quiet.mockRestore();
	});

	test("says when a texture did not load, and still gives the model", async () => {
		// As a browser answers for bytes that are no image.
		Object.defineProperty(globalThis, "createImageBitmap", {
			configurable: true,
			value: () => Promise.reject(new Error("not an image")),
		});
		let told = 0;
		const gltf = await loadModel(bytesOf(WITH_BROKEN_TEXTURE), () => {
			told += 1;
		});
		expect(told).toBe(1);
		expect(gltf.scene.children).toHaveLength(1);
	});

	test("a model that is not there fails, and is not called a texture", async () => {
		let told = 0;
		const load = loadModel("http://127.0.0.1:9/missing.glb", () => {
			told += 1;
		});
		expect(load).rejects.toBeDefined();
		await load.catch(() => undefined);
		expect(told).toBe(0);
	});
});
