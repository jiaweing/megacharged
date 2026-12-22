/// <reference types="bun" />
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { EffectSheet, Emitter } from "@mocodb/game-data/model-effects";
import {
	type InstancedBufferGeometry,
	Matrix4,
	type Mesh,
	Object3D,
	Scene,
	Vector3,
} from "three";

import { addParticles } from "./model-particles";
import {
	ParticleEmitter,
	type ParticleLook,
	rateShare,
} from "./particle-emitter";
import { startParticles } from "./particle-loader";

/* Made-up effects; nothing here comes from the game. */

const SHEET: EffectSheet = {
	columns: 2,
	frames: 4,
	height: 8,
	webp: "AAAA",
	width: 8,
};
const SPARK: Emitter = {
	alpha: [
		[0, 1],
		[1, 0],
	],
	blend: "additive",
	color: [1, 0.5, 0],
	follow: true,
	fps: 10,
	lifetime: [1, 1],
	rate: 10,
	sheet: 0,
	size: [[0, 0.5]],
};
const FRAME = 0.05;

const half = () => 0.5;

function run(particles: ParticleEmitter, seconds: number, bone: Matrix4): void {
	for (let step = 0; step < Math.round(seconds / FRAME); step += 1) {
		particles.step(FRAME, bone);
	}
}

function looks(particles: ParticleEmitter, bone: Matrix4): ParticleLook[] {
	const out: ParticleLook[] = [];
	particles.each(bone, (look) => {
		out.push({ ...look, position: look.position.clone() });
	});
	return out;
}

describe("an emitter", () => {
	const still = new Matrix4();

	test("keeps rate times lifetime particles alive", () => {
		const particles = new ParticleEmitter(SPARK, SHEET, 1, half);
		run(particles, 0.5, still);
		expect(Math.abs(particles.count - 5)).toBeLessThanOrEqual(1);
		run(particles, 3, still);
		expect(Math.abs(particles.count - 10)).toBeLessThanOrEqual(1);
		expect(particles.count).toBeLessThanOrEqual(particles.capacity);
	});

	test("a stall does not burst", () => {
		const particles = new ParticleEmitter(SPARK, SHEET, 1, half);
		particles.step(60, still);
		expect(particles.count).toBeLessThanOrEqual(1);
	});

	test("fades and plays its frames with age", () => {
		const particles = new ParticleEmitter(SPARK, SHEET, 1, half);
		run(particles, 3, still);
		const seen = looks(particles, still);
		const [oldest] = seen;
		const youngest = seen.at(-1);
		expect(oldest?.alpha).toBeLessThan(0.2);
		expect(youngest?.alpha).toBeGreaterThan(0.8);
		expect(new Set(seen.map(({ frame }) => frame))).toEqual(
			new Set([0, 1, 2, 3])
		);
	});

	test("moves with its bone, or stays where it was born", () => {
		const born = new Matrix4().makeScale(2, 2, 2).setPosition(1, 0, 0);
		const moved = new Matrix4().makeScale(2, 2, 2).setPosition(5, 0, 0);
		const place = (follow: boolean) => {
			const particles = new ParticleEmitter(
				{
					...SPARK,
					follow,
					offset: [
						[0, 0],
						[1, 1],
						[0, 0],
					],
				},
				SHEET,
				1,
				half
			);
			particles.step(0.1, born);
			const [look] = looks(particles, moved);
			return look;
		};
		expect(place(true)?.position).toEqual(new Vector3(5, 2, 0));
		expect(place(false)?.position).toEqual(new Vector3(1, 2, 0));
		expect(place(true)?.size).toBeCloseTo(1, 9);
		expect(place(false)?.size).toBeCloseTo(1, 9);
	});

	test("a budget lowers every rate by the same share", () => {
		expect(rateShare([SPARK], 150)).toBe(1);
		const share = rateShare([SPARK, { ...SPARK, rate: 30 }], 20);
		expect(share).toBe(0.5);
		expect(new ParticleEmitter(SPARK, SHEET, share).capacity).toBe(5);
	});
});

/** Everything here settles at once, so one turn of the clock is enough. */
const settled = () => new Promise((done) => setTimeout(done, 5));

/** A model with one emitter on its bone "orb". */
function model(): { bone: Object3D; root: Object3D; scene: Scene } {
	const scene = new Scene();
	const root = new Object3D();
	const bone = new Object3D();
	root.userData.gameEffects = { sheets: [SHEET], version: 1 };
	bone.userData.gameEffect = { emitters: [SPARK] };
	bone.position.set(0, 3, 0);
	root.add(bone);
	scene.add(root);
	return { bone, root, scene };
}

describe("particles in the viewer", () => {
	const real = Object.getOwnPropertyDescriptor(globalThis, "createImageBitmap");
	let closed = 0;
	const answer = (value: () => Promise<unknown>) =>
		Object.defineProperty(globalThis, "createImageBitmap", {
			configurable: true,
			value,
		});

	beforeEach(() => {
		closed = 0;
		answer(() =>
			Promise.resolve({
				close: () => {
					closed += 1;
				},
				height: 16,
				width: 16,
			})
		);
	});

	afterEach(() => {
		if (real) {
			Object.defineProperty(globalThis, "createImageBitmap", real);
		} else {
			Reflect.deleteProperty(globalThis, "createImageBitmap");
		}
	});

	test("draws each emitter once, at its bone, and cleans up", async () => {
		const { root, scene } = model();
		const particles = await addParticles(scene, root, 150);
		const [, mesh] = scene.children as Mesh<InstancedBufferGeometry>[];
		particles?.step(0.1);
		expect(scene.children).toHaveLength(2);
		expect(mesh?.geometry.instanceCount).toBe(1);
		expect(mesh?.geometry.getAttribute("place").getY(0)).toBeCloseTo(3, 5);
		// The model itself gets nothing more to frame.
		expect(root.children).toHaveLength(1);
		particles?.dispose();
		expect(scene.children).toEqual([root]);
		expect(closed).toBe(1);
	});

	test("effects that do not read draw nothing", async () => {
		const { bone, root, scene } = model();
		bone.userData.gameEffect = { emitters: [{ ...SPARK, blend: 3 }] };
		expect(await addParticles(scene, root, 150)).toBeUndefined();
		expect(scene.children).toEqual([root]);
	});

	test("the code is fetched only for a model with effects, in motion", async () => {
		let loads = 0;
		const load = () => {
			loads += 1;
			return Promise.resolve({ addParticles });
		};
		const plain = { root: new Object3D(), scene: new Scene() };
		startParticles(plain, { motion: true }, load).step(1);
		startParticles(model(), { motion: false }, load).step(1);
		expect(loads).toBe(0);
		const stage = model();
		const particles = startParticles(stage, { motion: true }, load);
		await settled();
		expect(loads).toBe(1);
		expect(stage.scene.children).toHaveLength(2);
		particles.dispose();
		expect(stage.scene.children).toHaveLength(1);
	});

	test("a viewer closed while they load leaves nothing behind", async () => {
		const stage = model();
		startParticles(stage, { motion: true }, () =>
			Promise.resolve({ addParticles })
		).dispose();
		await settled();
		expect(stage.scene.children).toEqual([stage.root]);
	});

	test("a picture that does not load leaves the model as it is", async () => {
		answer(() => Promise.reject(new Error("not an image")));
		const stage = model();
		const { promise, resolve } = Promise.withResolvers<void>();
		const particles = startParticles(stage, { motion: true, onError: resolve });
		await promise;
		particles.step(1);
		expect(stage.scene.children).toEqual([stage.root]);
	});
});
