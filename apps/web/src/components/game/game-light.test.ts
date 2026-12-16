/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import {
	BufferGeometry,
	Mesh,
	MeshStandardMaterial,
	ShaderLib,
	Vector2,
	Vector3,
} from "three";

import {
	addGameSurface,
	bounceHarmonics,
	bounceLight,
	keyDirection,
	lookOf,
	specularityOf,
	uvScrollOf,
} from "./game-light";

/** Surfaces facing from straight up to straight down. */
const FACINGS = [1, 0.5, 0, -0.5, -1].map(
	(up) => new Vector3(Math.sqrt(1 - up * up), up, 0)
);

describe("game light", () => {
	test("the key light comes from the upper left of the camera, side on", () => {
		const toKey = keyDirection();
		expect(toKey.length()).toBeCloseTo(1, 5);
		expect(toKey.x).toBeLessThan(-0.7);
		expect(toKey.y).toBeGreaterThan(0.6);
		expect(Math.abs(toKey.z)).toBeLessThan(0.1);
	});

	test("on the item screen the key light comes from the upper right, in front", () => {
		const toKey = keyDirection("gear");
		expect(toKey.length()).toBeCloseTo(1, 5);
		expect(toKey.x).toBeGreaterThan(0.5);
		expect(toKey.y).toBeGreaterThan(0.2);
		expect(toKey.z).toBeGreaterThan(0.2);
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
		expect(material.customProgramCacheKey()).toBe(
			"game-surface-bestiary-texture"
		);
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
		// The map feeds reflections only, and a metal reflects by its specularity.
		expect(shader.fragmentShader).toContain("iblIrradiance = vec3( 0.0 );");
		expect(shader.fragmentShader).toContain(
			"radiance *= mix( 1.0, gameSpec, material.metalness );"
		);
		const { fragmentShader } = shader;
		expect(fragmentShader.indexOf("iblIrradiance = vec3( 0.0 );")).toBeLessThan(
			fragmentShader.indexOf("#include <lights_fragment_end>")
		);
	});

	test("a golden skin keeps its lit colours and gets the game's gold glow, with no rim on gear", () => {
		const material = new MeshStandardMaterial();
		material.userData.golden = true;
		addGameSurface(new Mesh(new BufferGeometry(), material), "gear");
		expect(material.defines).toHaveProperty("GAME_GOLDEN");
		expect(material.customProgramCacheKey()).toBe(
			"game-surface-gear-value-golden"
		);
		const shader = {
			fragmentShader: ShaderLib.physical.fragmentShader,
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.physical.vertexShader,
		};
		material.onBeforeCompile(shader as never, undefined as never);
		const { fragmentShader } = shader;
		// uber.frag.shader, rogue_golden_weapon with _static: 1.7.
		expect(fragmentShader).toContain("vec3( 1.9, 1.0, 0.3 )");
		expect(fragmentShader).toContain(
			"gl_FragColor.rgb * vec3( 0.9, 0.6, 0.5 ) + gold * gold * 1.7"
		);
		expect(fragmentShader).toContain("#ifdef GAME_GOLDEN");
		expect(fragmentShader).not.toContain("vec3 rimHalf");
		const plain = new MeshStandardMaterial();
		addGameSurface(new Mesh(new BufferGeometry(), plain), "gear");
		expect(plain.defines).not.toHaveProperty("GAME_GOLDEN");
	});

	test("a vertex colour that holds data only does not tint the colour", () => {
		const material = new MeshStandardMaterial({ vertexColors: true });
		material.userData.specularity = { from: "vertex", value: 1 };
		material.userData.vertexTint = false;
		addGameSurface(new Mesh(new BufferGeometry(), material), "gear");
		expect(material.customProgramCacheKey()).toBe(
			"game-surface-gear-vertex-untinted"
		);
		const shader = {
			fragmentShader: ShaderLib.physical.fragmentShader,
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.physical.vertexShader,
		};
		material.onBeforeCompile(shader as never, undefined as never);
		expect(material.defines).toHaveProperty("GAME_UNTINTED");
		expect(shader.fragmentShader).toContain(
			"#ifndef GAME_UNTINTED\n\t\t#include <color_fragment>"
		);
		expect(shader.fragmentShader).toContain("gameSpec *= vColor.b;");
		const tinted = new MeshStandardMaterial({ vertexColors: true });
		addGameSurface(new Mesh(new BufferGeometry(), tinted), "gear");
		expect(tinted.defines).not.toHaveProperty("GAME_UNTINTED");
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

	test("gear stands in the item screen's bounce light", () => {
		const brightness = ({ b, g, r }: { b: number; g: number; r: number }) =>
			0.2126 * r + 0.7152 * g + 0.0722 * b;
		// wardrobe_lightzone: a teal sky, a peach mid and a bright sky blue ground.
		const above = bounceLight(1, "gear");
		const side = bounceLight(0, "gear");
		const below = bounceLight(-1, "gear");
		expect(above.g).toBeGreaterThan(above.r);
		expect(side.r).toBeGreaterThan(side.b);
		expect(below.b).toBeGreaterThan(below.r);
		// Far brighter than the bestiary's dusk, so whites stay white.
		for (const up of [1, 0, -1]) {
			expect(brightness(bounceLight(up, "gear"))).toBeGreaterThan(
				brightness(bounceLight(up)) * 1.5
			);
		}
		// Three bands soften its sharper turn from peach to blue a little:
		// within 0.16 of a light up to 1.4.
		const harmonics = bounceHarmonics(1, "gear");
		for (const normal of FACINGS) {
			const drawn = harmonics.getAt(normal, new Vector3());
			const wanted = bounceLight(normal.y, "gear");
			expect(Math.abs(drawn.x - wanted.r)).toBeLessThan(0.16);
			expect(Math.abs(drawn.y - wanted.g)).toBeLessThan(0.16);
			expect(Math.abs(drawn.z - wanted.b)).toBeLessThan(0.16);
		}
	});

	test("the item screen's colours are light values, so white gear is not pink", () => {
		// wardrobe_lightzone mid (0.98, 0.76, 0.68): read as sRGB its blue
		// would fall to 0.43 of its red, and white gear turned peach-pink.
		const side = bounceLight(0, "gear");
		expect(side.b / side.r).toBeGreaterThan(0.65);
		expect(side.b / side.r).toBeLessThan(0.75);
		// The bestiary's dusk keeps its sRGB colours: its violet mid.
		const dusk = bounceLight(0);
		expect(dusk.g / dusk.r).toBeLessThan(0.45);
	});

	test("the model file picks the look; creatures get the orange rim, gear none", () => {
		const gear = new Mesh(new BufferGeometry(), new MeshStandardMaterial());
		gear.userData.gameLook = "gear";
		expect(lookOf(gear)).toBe("gear");
		expect(lookOf(new Mesh())).toBe("bestiary");
		const odd = new Mesh();
		odd.userData.gameLook = "shiny";
		expect(lookOf(odd)).toBe("bestiary");

		const drawn = (look: "bestiary" | "gear") => {
			const material = new MeshStandardMaterial();
			addGameSurface(new Mesh(new BufferGeometry(), material), look);
			const shader = {
				fragmentShader: ShaderLib.physical.fragmentShader,
				uniforms: {} as Record<string, { value: unknown }>,
				vertexShader: ShaderLib.physical.vertexShader,
			};
			material.onBeforeCompile(shader as never, undefined as never);
			return { key: material.customProgramCacheKey(), shader };
		};
		const bestiary = drawn("bestiary");
		const item = drawn("gear");
		expect(item.key).toBe("game-surface-gear-value");
		expect(item.shader.fragmentShader).not.toBe(bestiary.shader.fragmentShader);
		const rimLine = (source: string) =>
			source.split("\n").find((line) => line.includes("* rim;")) ?? "";
		const [red = 0, green = 0, blue = 0] = (
			rimLine(bestiary.shader.fragmentShader).match(/-?\d+\.\d+/g) ?? []
		).map(Number);
		// bestiary_info "color##rimlight": an orange.
		expect(red).toBeGreaterThan(green);
		expect(green).toBeGreaterThan(blue);
		// The item screen shows clean white edges: the lilac rim of
		// weapon_render_conf tinted white gear pink.
		expect(rimLine(item.shader.fragmentShader)).toBe("");
	});

	test("a soft surface covers by the square of its opacity and slides with time", () => {
		// The Singularity's swirl (tools/extract models/opacity.ts).
		const drawn = (userData: Record<string, unknown>) => {
			const material = new MeshStandardMaterial();
			Object.assign(material.userData, userData);
			const surface = addGameSurface(
				new Mesh(new BufferGeometry(), material),
				"gear"
			);
			const shader = {
				fragmentShader: ShaderLib.physical.fragmentShader,
				uniforms: {} as Record<string, { value: unknown }>,
				vertexShader: ShaderLib.physical.vertexShader,
			};
			material.onBeforeCompile(shader as never, undefined as never);
			return { material, shader, surface };
		};
		const swirl = drawn({ softOpacity: true, uvScroll: [-0.1, 0.6] });
		expect(swirl.material.premultipliedAlpha).toBe(true);
		expect(swirl.shader.fragmentShader).toContain(
			"gl_FragColor.a *= gl_FragColor.a;"
		);
		expect(swirl.shader.vertexShader).toContain("vMapUv += gameSlide;");
		expect(swirl.material.defines).toHaveProperty("GAME_SOFT_OPACITY");
		expect(swirl.material.defines).toHaveProperty("GAME_SCROLL");
		swirl.surface.time.value = 2;
		expect(swirl.shader.uniforms.gameTime).toEqual({ value: 2 });
		expect(swirl.shader.uniforms.gameScroll).toEqual({
			value: new Vector2(-0.1, 0.6),
		});

		const plain = drawn({});
		expect(plain.material.premultipliedAlpha).toBe(false);
		expect(plain.material.defines).not.toHaveProperty("GAME_SOFT_OPACITY");
		expect(plain.material.defines).not.toHaveProperty("GAME_SCROLL");
	});

	test("a slide that is no pair of numbers is none", () => {
		const material = new MeshStandardMaterial();
		for (const odd of [undefined, "fast", [1], [1, "up"], [Number.NaN, 0]]) {
			material.userData.uvScroll = odd;
			expect(uvScrollOf(material)).toBeUndefined();
		}
	});
});
