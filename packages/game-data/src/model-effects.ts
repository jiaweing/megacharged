/**
 * The particle effects a 3D model carries (the Singularity's swirling orb,
 * the flames of the Pyro skin), in this project's own form: the models step
 * writes it into the glb (tools/extract/src/models/effects.ts) and the live
 * viewer plays it (apps/web, model-particles.ts).
 *
 * - The scene's extras hold the pictures: `gameEffects`, a ModelPictures.
 * - Each effect is an empty node under the bone it follows, whose extras hold
 *   its emitters: `gameEffect`, a NodeEffect.
 *
 * Everything is in plain units: seconds, and lengths in the units of the
 * bone, whose own size applies on top. A value the game's files do not make
 * certain has no place here: such an emitter is left out by the models step.
 */

export const EFFECTS_VERSION = 1;

/** Lowest and highest value; each particle gets one in between. */
export type Range = [min: number, max: number];

/**
 * A value over a particle's life: points of life share (0 at birth, 1 at
 * death) and value, in order of time, with straight lines in between.
 */
export type Curve = [share: number, value: number][];

/** Frames of equal size side by side in one WebP, left to right, top row first. */
export interface EffectSheet {
	/** Frames per row. */
	columns: number;
	/** Number of frames. */
	frames: number;
	/** Height of one frame in pixels. */
	height: number;
	/** The WebP file in base64. */
	webp: string;
	/** Width of one frame in pixels. */
	width: number;
}

export interface Emitter {
	/** Opacity over the life, 0 to 1. */
	alpha: Curve;
	/** Whether the picture adds light or covers what is behind it. */
	blend: "additive" | "normal";
	/** What the picture's colours are multiplied by, 0 to 1 each. */
	color: [number, number, number];
	/** Whether born particles keep moving with the bone. */
	follow: boolean;
	/** Frames per second, on a loop; needed when the sheet has several frames. */
	fps?: number;
	/** Seconds a particle lives. */
	lifetime: Range;
	/** Where a particle is born, from the bone (x, y, z); on it when left out. */
	offset?: [Range, Range, Range];
	/** Particles born per second. */
	rate: number;
	/** Index into the model's sheets. */
	sheet: number;
	/** Height of the picture over the life. */
	size: Curve;
	/** Units per second along the bone's axes; at rest when left out. */
	velocity?: [Range, Range, Range];
}

/** `gameEffects` in the extras of the scene. */
export interface ModelPictures {
	sheets: EffectSheet[];
	version: typeof EFFECTS_VERSION;
}

/** `gameEffect` in the extras of a node. */
export interface NodeEffect {
	emitters: Emitter[];
}

const MAX_SHEETS = 32;
const MAX_FRAMES = 256;
const MAX_SIDE = 1024;
const MAX_WEBP = 2_000_000;
const MAX_EMITTERS = 64;
const MAX_POINTS = 32;
const MAX_RATE = 1000;
const MAX_FPS = 120;
const MAX_SECONDS = 60;
const MAX_LENGTH = 10_000;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** Whether `value` is a number from `min` to `max` (never NaN). */
const within = (value: unknown, min: number, max: number): value is number =>
	typeof value === "number" && value >= min && value <= max;

const wholeWithin = (value: unknown, min: number, max: number): boolean =>
	Number.isInteger(value) && within(value, min, max);

const isRange = (value: unknown, min: number, max: number): boolean =>
	Array.isArray(value) &&
	value.length === 2 &&
	within(value[0], min, max) &&
	within(value[1], value[0], max);

const isBox = (value: unknown): boolean =>
	Array.isArray(value) &&
	value.length === 3 &&
	value.every((range) => isRange(range, -MAX_LENGTH, MAX_LENGTH));

function isCurve(value: unknown, max: number): boolean {
	if (
		!Array.isArray(value) ||
		value.length === 0 ||
		value.length > MAX_POINTS
	) {
		return false;
	}
	let last = 0;
	for (const point of value as unknown[]) {
		if (
			!(
				Array.isArray(point) &&
				point.length === 2 &&
				within(point[0], last, 1) &&
				within(point[1], 0, max)
			)
		) {
			return false;
		}
		[last] = point;
	}
	return true;
}

const isSheet = (value: unknown): value is EffectSheet =>
	isRecord(value) &&
	wholeWithin(value.frames, 1, MAX_FRAMES) &&
	wholeWithin(value.columns, 1, value.frames as number) &&
	wholeWithin(value.width, 1, MAX_SIDE) &&
	wholeWithin(value.height, 1, MAX_SIDE) &&
	typeof value.webp === "string" &&
	value.webp.length <= MAX_WEBP &&
	BASE64.test(value.webp);

/** The model's pictures, or undefined when `value` is not whole. */
export function readPictures(value: unknown): ModelPictures | undefined {
	return isRecord(value) &&
		value.version === EFFECTS_VERSION &&
		Array.isArray(value.sheets) &&
		value.sheets.length > 0 &&
		value.sheets.length <= MAX_SHEETS &&
		value.sheets.every(isSheet)
		? { sheets: value.sheets, version: EFFECTS_VERSION }
		: undefined;
}

/**
 * The name of the first field of an emitter that is missing or wrong, given
 * the model's sheets; undefined for a whole emitter.
 */
export function emitterProblem(
	value: unknown,
	sheets: readonly EffectSheet[]
): string | undefined {
	if (!isRecord(value)) {
		return "emitter";
	}
	const sheet = sheets[value.sheet as number];
	const checks: Record<keyof Emitter, boolean> = {
		alpha: isCurve(value.alpha, 1),
		blend: value.blend === "additive" || value.blend === "normal",
		color:
			Array.isArray(value.color) &&
			value.color.length === 3 &&
			value.color.every((part) => within(part, 0, 1)),
		follow: typeof value.follow === "boolean",
		fps:
			value.fps === undefined
				? sheet?.frames === 1
				: value.fps !== 0 && within(value.fps, 0, MAX_FPS),
		lifetime:
			isRange(value.lifetime, 0, MAX_SECONDS) &&
			(value.lifetime as Range)[0] > 0,
		offset: value.offset === undefined || isBox(value.offset),
		rate: value.rate !== 0 && within(value.rate, 0, MAX_RATE),
		sheet: Number.isInteger(value.sheet) && sheet !== undefined,
		size: isCurve(value.size, MAX_LENGTH),
		velocity: value.velocity === undefined || isBox(value.velocity),
	};
	// A wrong sheet comes first: whether the frame rate is needed hangs on it.
	return checks.sheet
		? Object.entries(checks).find(([, whole]) => !whole)?.[0]
		: "sheet";
}

/** The whole emitters of a node's `gameEffect`; the others are left out. */
export function readEmitters(
	value: unknown,
	sheets: readonly EffectSheet[]
): Emitter[] {
	return isRecord(value) && Array.isArray(value.emitters)
		? value.emitters
				.slice(0, MAX_EMITTERS)
				.filter(
					(emitter): emitter is Emitter =>
						emitterProblem(emitter, sheets) === undefined
				)
		: [];
}

/** The value of a curve at a share of the life (0 to 1). */
export function curveAt(curve: Curve, share: number): number {
	let [before] = curve;
	for (const point of curve) {
		if (point[0] >= share) {
			const span = point[0] - (before?.[0] ?? 0);
			const from = before?.[1] ?? point[1];
			return span > 0
				? from + ((point[1] - from) * (share - (before?.[0] ?? 0))) / span
				: point[1];
		}
		before = point;
	}
	return before?.[1] ?? 0;
}
