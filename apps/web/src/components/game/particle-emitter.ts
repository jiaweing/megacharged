import {
	curveAt,
	type EffectSheet,
	type Emitter,
	type Range,
} from "@mocodb/game-data/model-effects";
import { Matrix3, type Matrix4, Vector3 } from "three";

/**
 * The life of one emitter's particles, without the drawing
 * (model-particles.ts): when each is born, where it is, how it looks.
 */

interface Particle {
	age: number;
	life: number;
	/** In the bone's space when the emitter follows it, else in the world's. */
	position: Vector3;
	/** Size of the bone where the particle was born. */
	scale: number;
	velocity: Vector3;
}

/** How one particle is drawn now. */
export interface ParticleLook {
	alpha: number;
	/** Frame of the sheet. */
	frame: number;
	position: Vector3;
	/** Height in world units. */
	size: number;
}

/** A longer gap (a hidden tab, a stall) counts as this many seconds. */
const LONGEST_STEP = 0.1;
const NOWHERE: [Range, Range, Range] = [
	[0, 0],
	[0, 0],
	[0, 0],
];

/** Particles an emitter has alive at once when nothing holds it back. */
const wantedCount = ({ lifetime, rate }: Emitter): number =>
	Math.ceil(rate * lifetime[1]);

/** The share of every rate that keeps a model within `budget` particles. */
export const rateShare = (
	emitters: readonly Emitter[],
	budget: number
): number =>
	Math.min(
		1,
		budget /
			Math.max(
				1,
				emitters.reduce((sum, emitter) => sum + wantedCount(emitter), 0)
			)
	);

export class ParticleEmitter {
	/** Most particles alive at once. */
	readonly capacity: number;
	/** Alive particles, oldest first, so they keep their drawing order. */
	private alive: Particle[] = [];
	private readonly emitter: Emitter;
	/** Births due but not yet a whole particle. */
	private owed = 0;
	private readonly random: () => number;
	private readonly rate: number;
	private readonly sheet: EffectSheet;

	constructor(
		emitter: Emitter,
		sheet: EffectSheet,
		share = 1,
		random: () => number = Math.random
	) {
		this.emitter = emitter;
		this.sheet = sheet;
		this.random = random;
		this.rate = emitter.rate * share;
		this.capacity = Math.max(1, Math.floor(wantedCount(emitter) * share));
	}

	get count(): number {
		return this.alive.length;
	}

	/** Moves on by `seconds`, with the bone at `bone` (its world matrix). */
	step(seconds: number, bone: Matrix4): void {
		const delta = Math.min(Math.max(seconds, 0), LONGEST_STEP);
		for (const particle of this.alive) {
			particle.age += delta;
			particle.position.addScaledVector(particle.velocity, delta);
		}
		this.alive = this.alive.filter(({ age, life }) => age < life);
		this.owed += this.rate * delta;
		while (this.owed >= 1) {
			this.owed -= 1;
			if (this.alive.length < this.capacity) {
				this.alive.push(this.born(bone));
			}
		}
	}

	/** Tells `draw` how each alive particle looks; `look` is reused. */
	each(
		bone: Matrix4,
		draw: (look: Readonly<ParticleLook>, index: number) => void
	): void {
		const { alpha, follow, fps = 0, size } = this.emitter;
		const boneScale = bone.getMaxScaleOnAxis();
		const look = { alpha: 0, frame: 0, position: new Vector3(), size: 0 };
		for (const [index, particle] of this.alive.entries()) {
			const share = particle.age / particle.life;
			look.alpha = curveAt(alpha, share);
			look.frame = Math.floor(particle.age * fps) % this.sheet.frames;
			look.position.copy(particle.position);
			if (follow) {
				look.position.applyMatrix4(bone);
			}
			look.size = curveAt(size, share) * (follow ? boneScale : particle.scale);
			draw(look, index);
		}
	}

	private born(bone: Matrix4): Particle {
		const { follow, lifetime, offset, velocity } = this.emitter;
		const particle = {
			age: 0,
			life: this.between(lifetime),
			position: this.pointIn(offset ?? NOWHERE),
			scale: 1,
			velocity: this.pointIn(velocity ?? NOWHERE),
		};
		if (!follow) {
			particle.position.applyMatrix4(bone);
			particle.scale = bone.getMaxScaleOnAxis();
			particle.velocity.applyMatrix3(new Matrix3().setFromMatrix4(bone));
		}
		return particle;
	}

	private between([min, max]: Range): number {
		return min + (max - min) * this.random();
	}

	private pointIn([x, y, z]: [Range, Range, Range]): Vector3 {
		return new Vector3(this.between(x), this.between(y), this.between(z));
	}
}
