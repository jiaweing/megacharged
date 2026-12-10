/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { drawsOnGpu } from "./model-support";

const INFO = { UNMASKED_RENDERER_WEBGL: 0x92_46 };

const context = (renderer: string | null, withInfo = true) => ({
	getExtension: (name: string) =>
		withInfo && name === "WEBGL_debug_renderer_info" ? INFO : null,
	getParameter: (key: number) =>
		key === INFO.UNMASKED_RENDERER_WEBGL ? renderer : null,
});

const probe = (gl: ReturnType<typeof context> | null) =>
	drawsOnGpu(gl as Parameters<typeof drawsOnGpu>[0]);

describe("drawsOnGpu", () => {
	test("no context (refused for poor performance) keeps the picture", () => {
		expect(probe(null)).toBe(false);
	});

	test("WebGL drawn by the processor keeps the picture", () => {
		for (const name of [
			"ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
			"llvmpipe (LLVM 15.0.7, 256 bits)",
			"Microsoft Basic Render Driver",
			"Google SwiftShader",
		]) {
			expect(probe(context(name))).toBe(false);
		}
	});

	test("a graphics chip shows the live model", () => {
		for (const name of [
			"ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0, D3D11)",
			"Apple GPU",
			"Adreno (TM) 740",
			"Mali-G78",
		]) {
			expect(probe(context(name))).toBe(true);
		}
	});

	test("a browser that hides the renderer name shows the live model", () => {
		expect(probe(context(null, false))).toBe(true);
	});
});
