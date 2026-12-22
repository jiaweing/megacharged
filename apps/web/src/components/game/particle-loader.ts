import type { Object3D, Scene } from "three";

import type { Particles } from "./model-particles";

/**
 * Starts a model's particle effects next to the live model
 * (model-scene.ts). Their code is fetched only when the model has effects
 * and motion is wanted; until it is there, and for every other model, the
 * scene stays as it is.
 */

/** Particles alive at once in one viewer. */
const BUDGET = 150;
/** The same on a phone or tablet. */
const TOUCH_BUDGET = 60;

const budget = (): number =>
	typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches
		? TOUCH_BUDGET
		: BUDGET;

export interface ParticleOptions {
	/** Off for reduced motion: then there are no particles. */
	motion: boolean;
	/** The particles did not load; the model stays without them. */
	onError?: () => void;
}

type Load = () => Promise<
	Pick<typeof import("./model-particles"), "addParticles">
>;

export function startParticles(
	{ root, scene }: { root: Object3D; scene: Scene },
	options: ParticleOptions,
	load: Load = () => import("./model-particles")
): Particles {
	let particles: Particles | undefined;
	let gone = false;
	const start = async () => {
		try {
			const { addParticles } = await load();
			const added = gone
				? undefined
				: await addParticles(scene, root, budget());
			// The viewer can close while the pictures load.
			if (gone) {
				added?.dispose();
			} else {
				particles = added;
			}
		} catch {
			options.onError?.();
		}
	};
	if (options.motion && root.userData.gameEffects) {
		start();
	}
	return {
		dispose: () => {
			gone = true;
			particles?.dispose();
			particles = undefined;
		},
		step: (seconds) => particles?.step(seconds),
	};
}
