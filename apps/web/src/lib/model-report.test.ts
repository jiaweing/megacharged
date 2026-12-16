/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import {
	createModelGate,
	MODEL_REPORTS_KEY,
	MODEL_REPORTS_PER_TAB,
	modelPath,
	troubleOf,
} from "./model-report";

const tab = (start?: string) => {
	const kept = new Map<string, string>(
		start === undefined ? [] : [[MODEL_REPORTS_KEY, start]]
	);
	return {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => {
			kept.set(key, value);
		},
	};
};

describe("createModelGate", () => {
	test("a model reports each kind of trouble once per tab, reloads included", () => {
		const storage = tab();
		const gate = createModelGate(() => storage);
		expect(gate("model /a.glb")).toBe(true);
		expect(gate("model /a.glb")).toBe(false);
		expect(gate("webgl /a.glb")).toBe(true);
		const afterReload = createModelGate(() => storage);
		expect(afterReload("model /a.glb")).toBe(false);
		expect(afterReload("model /b.glb")).toBe(true);
	});

	test("a tab sends a few at most", () => {
		const storage = tab();
		const sent = Array.from({ length: 20 }, (_, index) =>
			createModelGate(() => storage)(`model /${index}.glb`)
		).filter(Boolean);
		expect(sent).toHaveLength(MODEL_REPORTS_PER_TAB);
	});

	test("still sends each once where storage is blocked, absent or odd", () => {
		const blocked = {
			getItem: () => {
				throw new Error("blocked");
			},
			setItem: () => {
				throw new Error("blocked");
			},
		};
		for (const storage of [blocked, undefined, tab("{not json"), tab("7")]) {
			const gate = createModelGate(() => storage);
			expect(gate("model /a.glb")).toBe(true);
			expect(gate("model /a.glb")).toBe(false);
		}
	});
});

describe("what a model report says", () => {
	test("the model goes by its path and version, not by its server", () => {
		expect(modelPath("https://files.example/models/boss/red.glb?v=1a")).toBe(
			"/models/boss/red.glb?v=1a"
		);
		expect(modelPath("/models/red.glb")).toBe("/models/red.glb");
	});

	test("a thrown error is told as it is, anything else by what happened", () => {
		const thrown = new Error("responded with 404");
		expect(troubleOf("model", thrown)).toBe(thrown);
		expect(troubleOf("texture").message).toBe(
			"A texture of the 3D model did not load"
		);
		expect(troubleOf("model", { type: "error" }).message).toBe(
			"The 3D model did not load"
		);
	});
});
