import { expect, test } from "bun:test";
import { Document } from "@gltf-transform/core";

import { applyGolden } from "../src/models/golden";

/*
 * The golden variant of a weapon skin is the game's rogue_golden_weapon
 * branch of the uber shader: it keeps the skin's own textures and colours,
 * and the site's viewer draws the gold on top.
 */

test("the golden copy keeps the skin's textures and colours and is marked golden", () => {
	const doc = new Document();
	const base = doc.createTexture("base");
	const normal = doc.createTexture("normal");
	const material = doc
		.createMaterial("gems")
		.setBaseColorTexture(base)
		.setNormalTexture(normal)
		.setBaseColorFactor([0.1, 0.8, 0.7, 1])
		.setMetallicFactor(0.4)
		.setExtras({ kept: 1 });

	applyGolden(doc);

	expect(material.getBaseColorTexture()).toBe(base);
	expect(material.getNormalTexture()).toBe(normal);
	expect(material.getBaseColorFactor()).toEqual([0.1, 0.8, 0.7, 1]);
	expect(material.getMetallicFactor()).toBe(0.4);
	expect(material.getExtras()).toEqual({ golden: true, kept: 1 });
});
