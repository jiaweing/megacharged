import {
	Color,
	CustomToneMapping,
	DataTexture,
	DirectionalLight,
	EquirectangularReflectionMapping,
	FloatType,
	LightProbe,
	LinearFilter,
	type Material,
	Matrix4,
	type MeshStandardMaterial,
	type Object3D,
	type PerspectiveCamera,
	PMREMGenerator,
	RGBAFormat,
	type Scene,
	ShaderChunk,
	SphericalHarmonics3,
	SRGBColorSpace,
	type Texture,
	type ToneMapping,
	Vector3,
	type WebGLRenderer,
} from "three";

/**
 * The game's own light for a creature on a menu screen, so a model on the
 * site looks the way it does in the bestiary. Every number comes from the
 * game files of 14.4.0:
 *
 * - sc3d/bestiary_info.json: the key light and rim light directions, the rim
 *   colour and the camera (sc3d/cam_mapinfo_boss.json).
 * - lightzones/_common/lz_bestiary_seen.json: the key light colour and the
 *   sky, mid and ground colours of the bounce light.
 * - the character shader (shader/uber): a wrapped key light, a bounce light
 *   that blends sky, mid and ground by how far a surface faces up, a rim on
 *   the edges turned away from the rim light, and the game's tone curve.
 *
 * The game is z-up; three.js is y-up. The key and rim lights ride on the
 * camera, as on the game's menu screen, where the model turns in front of a
 * fixed camera; the bounce light stays put in the world.
 */

const gameColor = (red: number, green: number, blue: number): Color =>
	new Color().setRGB(red, green, blue, SRGBColorSpace);

/** sc3d/cam_mapinfo_boss.json, the camera of bestiary_info. */
const GAME_CAMERA = {
	position: new Vector3(9.150_161, -12.230_324, 3.880_038_7),
	target: new Vector3(-0.59, 0.84, 0.84),
	up: new Vector3(0, 0, 1),
};
/** The game camera's field of view, in degrees. */
export const GAME_FIELD_OF_VIEW = 12;
/** "Direct light direction": the way the key light travels. */
const KEY_TRAVEL = new Vector3(1.225_159, 0.579_130_05, -1.078_700_1);
/** "direction##rimlight". */
const RIM_DIRECTION = new Vector3(-0.149_098_17, -1.704_188, -0.270_947_93);
/** "color##rimlight". */
const RIM_COLOR = gameColor(0.741_176_5, 0.407_843_14, 0.133_333_34);

/** lz_bestiary_seen: each colour times its intensity. */
const ZONE = {
	ground: gameColor(0.545_098_07, 0.078_431_375, 0.713_725_5).multiplyScalar(
		0.93
	),
	key: gameColor(1, 0.929_411_77, 0.850_980_4).multiplyScalar(2.07),
	mid: gameColor(0.729_411_8, 0.450_980_4, 0.862_745_1).multiplyScalar(0.5),
	sky: gameColor(0.631_372_6, 0.580_392_2, 0.917_647_06).multiplyScalar(0.65),
};

/** A game direction (z-up) seen from the game camera: right, up, toward it. */
function fromGameCamera(direction: Vector3): Vector3 {
	const view = new Matrix4().lookAt(
		GAME_CAMERA.position,
		GAME_CAMERA.target,
		GAME_CAMERA.up
	);
	return direction.clone().transformDirection(view.invert());
}

/** From the surface toward the key light, in camera space. */
export const TO_KEY = fromGameCamera(KEY_TRAVEL.clone().negate());
const RIM_IN_VIEW = fromGameCamera(RIM_DIRECTION);

const smoothstep = (from: number, to: number, value: number): number => {
	const share = Math.min(Math.max((value - from) / (to - from), 0), 1);
	return share * share * (3 - 2 * share);
};

/** Share of the sky colour by how far a surface faces up (-1 to 1). */
const skyShare = (up: number): number => smoothstep(-0.132, 1.202, up);
/** Share of the ground colour by how far a surface faces up. */
const groundShare = (up: number): number => 1 - smoothstep(-1.272, -0.062, up);

/** The game's bounce light on a surface by how far it faces up. */
export function bounceLight(up: number): Color {
	return ZONE.mid
		.clone()
		.add(ZONE.sky.clone().sub(ZONE.mid).multiplyScalar(skyShare(up)))
		.add(ZONE.ground.clone().sub(ZONE.mid).multiplyScalar(groundShare(up)));
}

/** Spherical harmonic band (0, 1 or 2) of each of the 9 probe terms. */
const BAND = [0, 1, 1, 1, 2, 2, 2, 2, 2] as const;
/** sqrt(4 pi / (2 band + 1)), from a band to the probe's terms. */
const BAND_SCALE = [0, 1, 2].map((band) =>
	Math.sqrt((4 * Math.PI) / (2 * band + 1))
);
const BAND_STEPS = 512;
const UP = new Vector3(0, 1, 0);

/** The 3 bands of a light that depends only on how far a surface faces up. */
function bandsOf(light: (up: number) => number): number[] {
	const bands = [0, 0, 0];
	const weight = (4 * Math.PI) / BAND_STEPS;
	for (let step = 0; step < BAND_STEPS; step += 1) {
		const up = -1 + (2 * (step + 0.5)) / BAND_STEPS;
		const value = weight * light(up);
		bands[0] += value * 0.282_095;
		bands[1] += value * 0.488_603 * up;
		bands[2] += value * 0.315_392 * (3 * up * up - 1);
	}
	return bands;
}

/**
 * The bounce light as light probe terms: the colour a surface facing a way
 * gets, times `scale`.
 */
export function bounceHarmonics(scale: number): SphericalHarmonics3 {
	const harmonics = new SphericalHarmonics3();
	const basis: number[] = [];
	SphericalHarmonics3.getBasisAt(UP, basis);
	const parts: [Color, number[]][] = [
		[ZONE.mid, bandsOf(() => 1)],
		[ZONE.sky.clone().sub(ZONE.mid), bandsOf(skyShare)],
		[ZONE.ground.clone().sub(ZONE.mid), bandsOf(groundShare)],
	];
	for (const [color, bands] of parts) {
		const tint = new Vector3(color.r, color.g, color.b);
		for (let term = 0; term < 9; term += 1) {
			const band = BAND[term] as 0 | 1 | 2;
			harmonics.coefficients[term]?.addScaledVector(
				tint,
				scale *
					(BAND_SCALE[band] ?? 0) *
					(bands[band] ?? 0) *
					(basis[term] ?? 0)
			);
		}
	}
	return harmonics;
}

/**
 * Share of the bounce light drawn by the scene's light map instead of the
 * probe: the game adds a fifth of the bounce light to the shine of a surface,
 * which only a light map gives a three.js metal.
 */
const MAP_SHARE = 0.2;
/** The light map only varies from top to bottom. */
const MAP_WIDTH = 8;
const MAP_HEIGHT = 64;

function bounceMap(renderer: WebGLRenderer): Texture {
	const pixels = new Float32Array(MAP_WIDTH * MAP_HEIGHT * 4);
	for (let row = 0; row < MAP_HEIGHT; row += 1) {
		const up = Math.sin(Math.PI * ((row + 0.5) / MAP_HEIGHT - 0.5));
		const color = bounceLight(up);
		for (let column = 0; column < MAP_WIDTH; column += 1) {
			pixels.set(
				[color.r, color.g, color.b, 1],
				(row * MAP_WIDTH + column) * 4
			);
		}
	}
	const flat = new DataTexture(
		pixels,
		MAP_WIDTH,
		MAP_HEIGHT,
		RGBAFormat,
		FloatType
	);
	flat.mapping = EquirectangularReflectionMapping;
	flat.magFilter = LinearFilter;
	flat.minFilter = LinearFilter;
	flat.needsUpdate = true;
	const generator = new PMREMGenerator(renderer);
	const map = generator.fromEquirectangular(flat).texture;
	generator.dispose();
	flat.dispose();
	return map;
}

/**
 * The game's tone curve and colour grade (shader/uber with
 * rogue_color_correction), then back to linear for three.js's sRGB output.
 */
const GAME_TONE = `
vec3 gameCurve( vec3 color ) {
	vec3 clamped = clamp( color, 0.0, 1.7 );
	vec3 squared = clamped * clamped;
	return ( ( 0.0264111 * squared - 0.254427 ) * squared + 1.10294 ) * clamped;
}
vec3 CustomToneMapping( vec3 color ) {
	vec3 curved = gameCurve( color * 1.1 );
	float sum = curved.r + curved.g + curved.b;
	vec3 grey = vec3( sum / 3.0 );
	curved = max( grey + ( curved - grey ) * ( 1.15 - 0.05 * sum ), 0.0 );
	vec3 shown = sqrt( curved );
	shown = clamp( shown * ( shown * ( 0.12049 * shown - 0.27298 ) + 1.1525 ), 0.0, 1.0 );
	return mix(
		pow( shown * 0.9478672986 + 0.0521327014, vec3( 2.4 ) ),
		shown * 0.0773993808,
		vec3( lessThanEqual( shown, vec3( 0.04045 ) ) )
	);
}`;
const PLAIN_TONE = "vec3 CustomToneMapping( vec3 color ) { return color; }";

/** The game's tone curve; only renderers that ask for CustomToneMapping use it. */
export function gameToneMapping(): ToneMapping {
	if (ShaderChunk.tonemapping_pars_fragment.includes(PLAIN_TONE)) {
		ShaderChunk.tonemapping_pars_fragment =
			ShaderChunk.tonemapping_pars_fragment.replace(PLAIN_TONE, GAME_TONE);
	}
	return CustomToneMapping;
}

const glslVector = ({ x, y, z }: { x: number; y: number; z: number }) =>
	`vec3( ${x.toFixed(5)}, ${y.toFixed(5)}, ${z.toFixed(5)} )`;
const glslColor = ({ b, g, r }: Color) => glslVector({ x: r, y: g, z: b });

/**
 * Added to a surface before the tone curve, in camera space:
 *
 * - the wrapped key light: the game lights a surface by
 *   max(0.5 + 2/3 cos, 0), past the edge of the lit side, where three.js
 *   draws max(cos, 0); this adds the rest.
 * - the rim: edges turned away from the rim light glow in its colour, up to
 *   1.6 times.
 */
const GAME_SURFACE = `
	{
		float keyFacing = dot( normal, ${glslVector(TO_KEY)} );
		float keyRest = max( 0.5 + 0.6666667 * keyFacing, 0.0 ) - max( keyFacing, 0.0 );
		gl_FragColor.rgb += material.diffuseContribution * ${glslColor(ZONE.key)} * keyRest;
		vec3 rimHalf = normalize( ${glslVector(RIM_IN_VIEW)} + normalize( vViewPosition ) );
		float rim = clamp( ( dot( normal, rimHalf ) - 0.1 ) * -10.666667, 0.0, 1.6 );
		gl_FragColor.rgb += ${glslColor(RIM_COLOR)} * rim;
	}
	#include <tonemapping_fragment>`;

/** Gives every lit material of a model the game's wrapped key light and rim. */
export function addGameSurface(root: Object3D): void {
	root.traverse((node) => {
		const { material } = node as Partial<{ material: Material | Material[] }>;
		for (const each of [material ?? []].flat()) {
			if (!(each as Partial<MeshStandardMaterial>).isMeshStandardMaterial) {
				continue;
			}
			each.onBeforeCompile = (shader) => {
				shader.fragmentShader = shader.fragmentShader.replace(
					"#include <tonemapping_fragment>",
					GAME_SURFACE
				);
			};
			each.customProgramCacheKey = () => "game-surface";
			each.needsUpdate = true;
		}
	});
}

/** Lights a scene the game's way; the key light rides on the camera. */
export function addGameLight(
	renderer: WebGLRenderer,
	scene: Scene,
	camera: PerspectiveCamera
): void {
	scene.environment = bounceMap(renderer);
	scene.environmentIntensity = MAP_SHARE;
	// three.js divides light on a matte surface by pi; the game does not.
	const key = new DirectionalLight(ZONE.key.clone(), Math.PI);
	key.position.copy(TO_KEY);
	key.target.position.set(0, 0, 0);
	camera.add(key, key.target);
	scene.add(camera);
	const probe = new LightProbe(bounceHarmonics(Math.PI * (1 - MAP_SHARE)), 1);
	scene.add(probe);
}
