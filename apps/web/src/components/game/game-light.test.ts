/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import {
	BufferGeometry,
	Mesh,
	MeshStandardMaterial,
	ShaderLib,
	Vector3,
} from "three";

import {
	addGameSurface,
	bounceHarmonics,
	bounceLight,
	specularityOf,
	TO_KEY,
} from "./game-light";

/** Surfaces facing from straight up to straight down. */
const FACINGS = [1, 0.5, 0, -0.5, -1].map(
	(up) => new Vector3(Math.sqrt(1 - up * up), up, 0)
);

describe("game light", () => {
	test("the key light comes from the upper left of the camera, side on", () => {
		expect(TO_KEY.length()).toBeCloseTo(1, 5);
		expect(TO_KEY.x).toBeLessThan(-0.7);
		expect(TO_KEY.y).toBeGreaterThan(0.6);
		expect(Math.abs(TO_KEY.z)).toBeLessThan(0.1);
	});

	test("the probe keeps the bounce light within a few hundredths", () => {
		const harmonics = bounceHarmonics(1);
		for (const normal of FACINGS) {
			const drawn = harmonics.getAt(normal, new Vector3());
			const wanted = bounceLight(normal.y);
			expect(Math.abs(drawn.x - wanted.r)).toBeLessThan(0.04);
			expect(Math.abs(drawn.y - wanted.g)).toBeLessThan(0.04);
			expect(Math.abs(drawn.z - wanted.b)).toBeLessThan(0.04);
		}
	});

	test("the probe turns with neither the camera nor the model", () => {
		const harmonics = bounceHarmonics(1);
		const front = harmonics.getAt(new Vector3(0, 0, 1), new Vector3());
		const side = harmonics.getAt(new Vector3(1, 0, 0), new Vector3());
		expect(front.distanceTo(side)).toBeLessThan(1e-6);
	});

	test("a material's specularity comes from the models step, else the old full rim", () => {
		const kept = new MeshStandardMaterial();
		kept.userData.specularity = { from: "value", value: 0.13 };
		expect(specularityOf(kept)).toEqual({ from: "value", value: 0.13 });
		const mapped = new MeshStandardMaterial();
		mapped.userData.specularity = { from: "texture", value: 1 };
		expect(specularityOf(mapped)).toEqual({ from: "texture", value: 1 });
		const odd = new MeshStandardMaterial();
		odd.userData.specularity = { from: "paint", value: 3 };
		expect(specularityOf(odd)).toEqual({ from: "value", value: 1 });
		expect(specularityOf(new MeshStandardMaterial())).toEqual({
			from: "value",
			value: 1,
		});
	});

	test("each lit material gets its own specularity and the shared feet height", () => {
		const material = new MeshStandardMaterial();
		material.userData.specularity = { from: "texture", value: 1 };
		const root = new Mesh(new BufferGeometry(), material);
		const surface = addGameSurface(root);
		expect(material.defines).toHaveProperty("GAME_SPECULAR_MAP");
		expect(material.customProgramCacheKey()).toBe("game-surface-texture");
		const shader = {
			fragmentShader: ShaderLib.physical.fragmentShader,
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.physical.vertexShader,
		};
		surface.ground.value = -0.5;
		material.onBeforeCompile(shader as never, undefined as never);
		expect(shader.uniforms.gameGround).toEqual({ value: -0.5 });
		expect(shader.uniforms.gameSpecular).toEqual({ value: 1 });
		expect(shader.vertexShader).toContain("vGameHeight =");
		expect(shader.fragmentShader).toContain("specularColorBlended *= gameSpec");
		expect(shader.fragmentShader).toContain("min( gameSpec * 1.5, 1.0 )");
	});

	test("the bounce light is sky above, mid at the side and ground below", () => {
		const above = bounceLight(1);
		const side = bounceLight(0);
		const below = bounceLight(-1);
		// lz_bestiary_seen: a lilac sky, a violet mid and a deep purple ground.
		expect(above.b).toBeGreaterThan(above.r);
		expect(below.g).toBeLessThan(side.g);
		expect(below.g).toBeLessThan(above.g);
	});
});
