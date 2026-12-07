import { describe, expect, test } from "bun:test";

import { requireModelManifest } from "../src/import/art-links";
import type { ModelManifest } from "../src/models/manifest";

/* A made-up manifest in the shape the models step writes. */
function manifest(gameVersion: string): ModelManifest {
	return {
		characters: {},
		createdAt: "2026-12-07T00:00:00.000Z",
		failures: [],
		gameVersion,
		models: {},
		tools: {},
		unresolved: [],
	};
}

describe("model manifest guard", () => {
	test("an import without art/models.json is refused, so models are never pruned by accident", () => {
		expect(() => requireModelManifest(undefined, "14.4.0", false)).toThrow(
			"art/models.json is missing"
		);
	});

	test("--without-models lets an import go ahead with no models", () => {
		expect(requireModelManifest(undefined, "14.4.0", true)).toBeUndefined();
	});

	test("a manifest of the same version is used", () => {
		const models = manifest("14.4.0");
		expect(requireModelManifest(models, "14.4.0", false)).toBe(models);
	});

	test("a manifest of another version is refused, with or without the flag", () => {
		expect(() =>
			requireModelManifest(manifest("14.3.0"), "14.4.0", false)
		).toThrow("art/models.json is for 14.3.0, not 14.4.0");
		expect(() =>
			requireModelManifest(manifest("14.3.0"), "14.4.0", true)
		).toThrow("art/models.json is for 14.3.0, not 14.4.0");
	});
});
