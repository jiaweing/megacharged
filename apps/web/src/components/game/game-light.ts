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

/**
 * Which light a model stands in: monsters and bosses the bestiary's, as the
 * game files give it; weapons and gadgets ("gear", tagged in the model file
 * by the models step) a near-neutral version of it, as the game's gear
 * screen shows them: the same key light, with the bounce and rim colours
 * turned to greys of the same brightness, so creams and whites stay cream
 * and white instead of taking on the bestiary's magenta.
 */
export type GameLook = "bestiary" | "gear";

/**
 * A look's colours. The bounce light is the mid colour plus shares of the
 * sky and ground colours over it (three.js clamps each of those at 0).
 */
interface LookColors {
	groundOverMid: Color;
	key: Color;
	mid: Color;
	rim: Color;
	skyOverMid: Color;
}

/** A grey of the colour's brightness (linear Rec. 709 luminance). */
const neutral = (color: Color): Color => {
	const grey = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
	return new Color(grey, grey, grey);
};

const BESTIARY: LookColors = {
	groundOverMid: ZONE.ground.clone().sub(ZONE.mid),
	key: ZONE.key,
	mid: ZONE.mid,
	rim: RIM_COLOR,
	skyOverMid: ZONE.sky.clone().sub(ZONE.mid),
};

const LOOKS: Record<GameLook, LookColors> = {
	bestiary: BESTIARY,
	// Each part turned grey, so every way a surface faces is as bright as in the bestiary.
	gear: {
		groundOverMid: neutral(BESTIARY.groundOverMid),
		key: BESTIARY.key,
		mid: neutral(BESTIARY.mid),
		rim: neutral(BESTIARY.rim),
		skyOverMid: neutral(BESTIARY.skyOverMid),
	},
};

/** The look a model file asks for (its scene's extras), else the bestiary. */
export function lookOf(root: Object3D): GameLook {
	return root.userData.gameLook === "gear" ? "gear" : "bestiary";
}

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
export function bounceLight(up: number, look: GameLook = "bestiary"): Color {
	const { groundOverMid, mid, skyOverMid } = LOOKS[look];
	return mid
		.clone()
		.add(skyOverMid.clone().multiplyScalar(skyShare(up)))
		.add(groundOverMid.clone().multiplyScalar(groundShare(up)));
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
export function bounceHarmonics(
	scale: number,
	look: GameLook = "bestiary"
): SphericalHarmonics3 {
	const harmonics = new SphericalHarmonics3();
	const basis: number[] = [];
	SphericalHarmonics3.getBasisAt(UP, basis);
	const { groundOverMid, mid, skyOverMid } = LOOKS[look];
	const parts: [Color, number[]][] = [
		[mid, bandsOf(() => 1)],
		[skyOverMid, bandsOf(skyShare)],
		[groundOverMid, bandsOf(groundShare)],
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

/** The reflection map only varies from top to bottom. */
const MAP_WIDTH = 8;
const MAP_HEIGHT = 64;

function bounceMap(renderer: WebGLRenderer, look: GameLook): Texture {
	const pixels = new Float32Array(MAP_WIDTH * MAP_HEIGHT * 4);
	for (let row = 0; row < MAP_HEIGHT; row += 1) {
		const up = Math.sin(Math.PI * ((row + 0.5) / MAP_HEIGHT - 0.5));
		const color = bounceLight(up, look);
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
 * How shiny the game draws a surface, as the models step keeps it in the
 * material's extras (tools/extract/src/models/materials.ts): a plain value,
 * the red of the metal and roughness texture, or the blue of the vertex
 * colour.
 */
export interface GameSpecularity {
	from: "texture" | "value" | "vertex";
	value: number;
}

/**
 * The material's specularity; a model made before it was kept draws at 1,
 * which is how every surface was drawn then.
 */
export function specularityOf(material: Material): GameSpecularity {
	const kept = material.userData.specularity as
		| Partial<GameSpecularity>
		| undefined;
	const from = kept?.from;
	const value = kept?.value;
	if (
		(from === "texture" || from === "value" || from === "vertex") &&
		typeof value === "number" &&
		Number.isFinite(value)
	) {
		return { from, value: Math.min(Math.max(value, 0), 1) };
	}
	return { from: "value", value: 1 };
}

const SURFACE_VERTEX_DECLARE = `
varying float vGameHeight;
void main() {`;

const SURFACE_VERTEX_BODY = `#include <project_vertex>
	vGameHeight = ( modelMatrix * vec4( transformed, 1.0 ) ).y;`;

const SURFACE_FRAGMENT_DECLARE = `
uniform float gameSpecular;
uniform float gameGround;
varying float vGameHeight;
void main() {`;

/** The surface's specularity, read once its metal and roughness are. */
const SURFACE_SPECULARITY = `#include <metalnessmap_fragment>
	float gameSpec = gameSpecular;
	#if defined( GAME_SPECULAR_MAP ) && defined( USE_METALNESSMAP )
		gameSpec *= texture2D( metalnessMap, vMetalnessMapUv ).r;
	#endif
	#if defined( GAME_SPECULAR_VERTEX ) && defined( USE_COLOR )
		gameSpec *= vColor.b;
	#endif`;

/** The game scales all of a surface's shine by its specularity. */
const SURFACE_SHINE = `#include <lights_physical_fragment>
	material.specularColorBlended *= gameSpec;
	material.specularF90 *= gameSpec;`;

/**
 * The game reflects the whole bounce light on a shiny surface (the uber
 * shader's reflection term, times specularity; for a metal tinted by its
 * colour), while the matte share of the bounce light comes from the probe
 * alone. So the scene's map only feeds reflections: its matte share is
 * dropped here, and a metal's reflection is scaled by its specularity, which
 * three.js would otherwise leave at full.
 */
const SURFACE_REFLECTION = `#include <lights_fragment_maps>
	iblIrradiance = vec3( 0.0 );
	radiance *= mix( 1.0, gameSpec, material.metalness );`;

/**
 * Added to a surface before the tone curve, in camera space:
 *
 * - the wrapped key light: the game lights a surface by
 *   max(0.5 + 2/3 cos, 0), past the edge of the lit side, where three.js
 *   draws max(cos, 0); this adds the rest.
 * - more of the sky colour higher up: up to 0.8 of it from 0.2 to 5.9 units
 *   above the feet.
 * - the rim: edges turned away from the rim light glow in its colour, up to
 *   1.6 times, on shiny surfaces only (times specularity times 1.5, at most
 *   1), fading out in the lowest 2/3 of a unit, so a matte body and the feet
 *   keep their own colour.
 *
 * The colours are the look's (LOOKS).
 */
function gameSurfaceChunk(look: GameLook): string {
	const { key, rim: rimColor, skyOverMid } = LOOKS[look];
	return `
	{
		float gameHeight = vGameHeight - gameGround;
		float keyFacing = dot( normal, ${glslVector(TO_KEY)} );
		float keyRest = max( 0.5 + 0.6666667 * keyFacing, 0.0 ) - max( keyFacing, 0.0 );
		gl_FragColor.rgb += material.diffuseContribution * ${glslColor(key)} * keyRest;
		gl_FragColor.rgb += material.diffuseContribution * ${glslColor(skyOverMid)}
			* clamp( gameHeight * 0.14 - 0.03, 0.0, 0.8 );
		vec3 rimHalf = normalize( ${glslVector(RIM_IN_VIEW)} + normalize( vViewPosition ) );
		float rim = clamp( ( dot( normal, rimHalf ) - 0.1 ) * -10.666667, 0.0, 1.6 );
		rim *= min( gameSpec * 1.5, 1.0 ) * clamp( gameHeight * 1.5, 0.0, 1.0 );
		gl_FragColor.rgb += ${glslColor(rimColor)} * rim;
	}
	#include <tonemapping_fragment>`;
}

/** The world height of the model's feet, shared by its materials. */
export interface GameSurface {
	ground: { value: number };
}

/**
 * Gives every lit material of a model the game's wrapped key light, sky
 * height, shine and rim; set `ground` to the height of the model's feet.
 */
export function addGameSurface(
	root: Object3D,
	look: GameLook = "bestiary"
): GameSurface {
	const surface: GameSurface = { ground: { value: 0 } };
	const surfaceChunk = gameSurfaceChunk(look);
	root.traverse((node) => {
		const { material } = node as Partial<{ material: Material | Material[] }>;
		for (const each of [material ?? []].flat()) {
			if (!(each as Partial<MeshStandardMaterial>).isMeshStandardMaterial) {
				continue;
			}
			const specularity = specularityOf(each);
			each.defines = {
				...each.defines,
				...(specularity.from === "texture" ? { GAME_SPECULAR_MAP: "" } : {}),
				...(specularity.from === "vertex" ? { GAME_SPECULAR_VERTEX: "" } : {}),
			};
			each.onBeforeCompile = (shader) => {
				shader.uniforms.gameSpecular = { value: specularity.value };
				shader.uniforms.gameGround = surface.ground;
				shader.vertexShader = shader.vertexShader
					.replace("void main() {", SURFACE_VERTEX_DECLARE)
					.replace("#include <project_vertex>", SURFACE_VERTEX_BODY);
				shader.fragmentShader = shader.fragmentShader
					.replace("void main() {", SURFACE_FRAGMENT_DECLARE)
					.replace("#include <metalnessmap_fragment>", SURFACE_SPECULARITY)
					.replace("#include <lights_physical_fragment>", SURFACE_SHINE)
					.replace("#include <lights_fragment_maps>", SURFACE_REFLECTION)
					.replace("#include <tonemapping_fragment>", surfaceChunk);
			};
			each.customProgramCacheKey = () =>
				`game-surface-${look}-${specularity.from}`;
			each.needsUpdate = true;
		}
	});
	return surface;
}

/** Lights a scene the game's way; the key light rides on the camera. */
export function addGameLight(
	renderer: WebGLRenderer,
	scene: Scene,
	camera: PerspectiveCamera,
	look: GameLook = "bestiary"
): void {
	// Reflections only (SURFACE_REFLECTION), at full strength as in the game.
	scene.environment = bounceMap(renderer, look);
	scene.environmentIntensity = 1;
	// three.js divides light on a matte surface by pi; the game does not.
	const key = new DirectionalLight(LOOKS[look].key.clone(), Math.PI);
	key.position.copy(TO_KEY);
	key.target.position.set(0, 0, 0);
	camera.add(key, key.target);
	scene.add(camera);
	const probe = new LightProbe(bounceHarmonics(Math.PI, look), 1);
	scene.add(probe);
}
