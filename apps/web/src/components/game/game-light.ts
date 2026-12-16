import {
	Color,
	CustomToneMapping,
	DataTexture,
	DirectionalLight,
	EquirectangularReflectionMapping,
	FloatType,
	LightProbe,
	LinearFilter,
	LinearSRGBColorSpace,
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
	Vector2,
	Vector3,
	type WebGLRenderer,
} from "three";

/**
 * The game's own light for a model on a menu screen, so a model on the site
 * looks the way it does in the game. Every number comes from the game files
 * of 14.4.0. A creature stands in the bestiary's light:
 *
 * - sc3d/bestiary_info.json: the key light and rim light directions, the rim
 *   colour and the camera (sc3d/cam_mapinfo_boss.json).
 * - lightzones/_common/lz_bestiary_seen.json: the key light colour and the
 *   sky, mid and ground colours of the bounce light.
 *
 * A weapon or gadget stands in the light of the game's item screen
 * (logic_assets/global_conf confWeaponItemRender):
 *
 * - sc3d/weapon_render_conf.json: the key light direction and the camera
 *   (sc3d/cam_gear_weapon_item.json).
 * - lightzones/_common/wardrobe_lightzone.json: the key light colour and the
 *   bounce light colours, read as light values (zoneSpace), so white gear
 *   comes out white as on the item screen.
 *
 * Both are drawn with the game's shader (shader/uber): a wrapped key light,
 * a bounce light that blends sky, mid and ground by how far a surface faces
 * up, and the game's tone curve. A creature also gets the character
 * shader's rim on the edges turned away from the rim light. Gear does not:
 * the uber shader draws the rim only for characters, and the game's item
 * screen shows clean white edges, while the lilac rim of
 * weapon_render_conf.json tinted the white parts of gear pink and lilac.
 *
 * The game is z-up; three.js is y-up. The key and rim lights ride on the
 * camera, as on the game's menu screens, where the model turns in front of a
 * fixed camera; the bounce light stays put in the world. The site starts
 * every model at the same angle (model-stage.ts): the item screen turns each
 * item toward its camera with the item's own animation, which the models
 * step does not keep, so its camera angle alone would show some items end on.
 */

const gameColor = (red: number, green: number, blue: number): Color =>
	new Color().setRGB(red, green, blue, SRGBColorSpace);

interface GameCamera {
	position: Vector3;
	target: Vector3;
}

const GAME_UP = new Vector3(0, 0, 1);

/** The camera field of view the site frames every model with, in degrees. */
export const GAME_FIELD_OF_VIEW = 12;

/**
 * Which light a model stands in: monsters and bosses the bestiary's, weapons
 * and gadgets ("gear", tagged in the model file by the models step) the
 * item screen's.
 */
export type GameLook = "bestiary" | "gear";

/**
 * A look's light. The bounce light is the mid colour plus shares of the sky
 * and ground colours over it, which can be below 0 where the sky or ground
 * has less of a colour than the mid. The directions are in camera space:
 * right, up, toward the camera.
 */
interface LookLight {
	groundOverMid: Color;
	key: Color;
	mid: Color;
	/** The rim light's colour and direction; none on gear. */
	rim?: { color: Color; inView: Vector3 };
	skyOverMid: Color;
	/** From the surface toward the key light. */
	toKey: Vector3;
}

/** A lightzone colour times its intensity. */
const zoneColor = (
	[red, green, blue, intensity]: readonly [number, number, number, number],
	space: GameLightFiles["zoneSpace"]
): Color =>
	(space === "linear"
		? new Color().setRGB(red, green, blue, LinearSRGBColorSpace)
		: gameColor(red, green, blue)
	).multiplyScalar(intensity);

interface GameLightFiles {
	camera: GameCamera;
	/** "Direct light direction": the way the key light travels. */
	keyTravel: Vector3;
	/** "color##rimlight" and "direction##rimlight", for a look with a rim. */
	rim?: { color: Color; direction: Vector3 };
	/** The lightzone: colour and intensity of each part. */
	zone: Record<
		"ground" | "key" | "mid" | "sky",
		readonly [number, number, number, number]
	>;
	/**
	 * How the lightzone's colours are read: as sRGB (the bestiary, whose dusk
	 * colours are drawn as they look), or as light values as written (the
	 * item screen). Read as sRGB, the item screen's warm key and peach mid
	 * light keep far more red than blue, so white gear stops short of white
	 * and turns peach-pink, with lavender where the blue ground light takes
	 * over; in the game's item screen the same whites are pure white.
	 */
	zoneSpace: "linear" | "srgb";
}

/** `color` minus `base`; three.js's own subtraction stops at 0. */
const over = (color: Color, base: Color): Color =>
	new Color(color.r - base.r, color.g - base.g, color.b - base.b);

/** A game direction (z-up) seen from the game camera. */
function fromGameCamera(direction: Vector3, camera: GameCamera): Vector3 {
	const view = new Matrix4().lookAt(camera.position, camera.target, GAME_UP);
	return direction.clone().transformDirection(view.invert());
}

function lookLight(files: GameLightFiles): LookLight {
	const ground = zoneColor(files.zone.ground, files.zoneSpace);
	const mid = zoneColor(files.zone.mid, files.zoneSpace);
	const sky = zoneColor(files.zone.sky, files.zoneSpace);
	return {
		groundOverMid: over(ground, mid),
		key: zoneColor(files.zone.key, files.zoneSpace),
		mid,
		...(files.rim
			? {
					rim: {
						color: files.rim.color,
						inView: fromGameCamera(files.rim.direction, files.camera),
					},
				}
			: {}),
		skyOverMid: over(sky, mid),
		toKey: fromGameCamera(files.keyTravel.clone().negate(), files.camera),
	};
}

const LOOKS: Record<GameLook, LookLight> = {
	bestiary: lookLight({
		camera: {
			position: new Vector3(9.150_161, -12.230_324, 3.880_038_7),
			target: new Vector3(-0.59, 0.84, 0.84),
		},
		keyTravel: new Vector3(1.225_159, 0.579_130_05, -1.078_700_1),
		rim: {
			color: gameColor(0.741_176_5, 0.407_843_14, 0.133_333_34),
			direction: new Vector3(-0.149_098_17, -1.704_188, -0.270_947_93),
		},
		zone: {
			ground: [0.545_098_07, 0.078_431_375, 0.713_725_5, 0.93],
			key: [1, 0.929_411_77, 0.850_980_4, 2.07],
			mid: [0.729_411_8, 0.450_980_4, 0.862_745_1, 0.5],
			sky: [0.631_372_6, 0.580_392_2, 0.917_647_06, 0.65],
		},
		zoneSpace: "srgb",
	}),
	gear: lookLight({
		camera: {
			position: new Vector3(-2.160_680_5, -4.033_805, 1.087_310_1),
			target: new Vector3(-0.019_508_889, -0.061_108_463, 0.033_195_097),
		},
		keyTravel: new Vector3(-1.011_447_7, 1.100_712, -0.874_888_54),
		zone: {
			ground: [0.517_647_1, 0.823_529_4, 1, 1.55],
			key: [0.756_862_76, 0.662_745_1, 0.541_176_5, 1.81],
			mid: [0.984_313_7, 0.756_862_76, 0.678_431_4, 0.91],
			sky: [0.156_862_75, 0.831_372_56, 0.886_274_5, 0.79],
		},
		zoneSpace: "linear",
	}),
};

/** The look a model file asks for (its scene's extras), else the bestiary. */
export function lookOf(root: Object3D): GameLook {
	return root.userData.gameLook === "gear" ? "gear" : "bestiary";
}

/** From the surface toward the key light, in camera space. */
export const keyDirection = (look: GameLook = "bestiary"): Vector3 =>
	LOOKS[look].toKey.clone();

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

/**
 * How fast the game slides a material's textures, in texture widths and
 * heights per second (`extras.uvScroll`, tools/extract/src/models/opacity.ts):
 * the swirl of the Singularity turns this way.
 */
export function uvScrollOf(material: Material): Vector2 | undefined {
	const kept = material.userData.uvScroll as unknown;
	if (!Array.isArray(kept)) {
		return;
	}
	const [u, v] = kept;
	return Number.isFinite(u) && Number.isFinite(v)
		? new Vector2(u, v)
		: undefined;
}

const SURFACE_VERTEX_DECLARE = `
varying float vGameHeight;
#ifdef GAME_SCROLL
	uniform vec2 gameScroll;
	uniform float gameTime;
#endif
void main() {`;

/** Every texture of a material slides alike, as in the game's shader. */
const SURFACE_VERTEX_UV = `#include <uv_vertex>
	#ifdef GAME_SCROLL
		vec2 gameSlide = fract( gameScroll * gameTime );
		#ifdef USE_MAP
			vMapUv += gameSlide;
		#endif
		#ifdef USE_EMISSIVEMAP
			vEmissiveMapUv += gameSlide;
		#endif
		#ifdef USE_METALNESSMAP
			vMetalnessMapUv += gameSlide;
		#endif
		#ifdef USE_ROUGHNESSMAP
			vRoughnessMapUv += gameSlide;
		#endif
	#endif`;

/**
 * A soft surface (`extras.softOpacity`, tools/extract/src/models/opacity.ts):
 * the game gives the frame the colour times its opacity texture, already
 * multiplied, and covers what is behind it by the square of that.
 */
const SURFACE_SOFT_OPACITY = `#include <premultiplied_alpha_fragment>
	#ifdef GAME_SOFT_OPACITY
		gl_FragColor.a *= gl_FragColor.a;
	#endif`;

/** The vertex colour without its tint; on a soft surface its alpha counts. */
const SURFACE_VERTEX_COLOUR = `#ifndef GAME_UNTINTED
		#include <color_fragment>
	#elif defined( GAME_SOFT_OPACITY ) && defined( USE_COLOR_ALPHA )
		diffuseColor.a *= vColor.a;
	#endif`;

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
 *   keep their own colour. Creatures only: gear has no rim (LOOKS).
 *
 * The colours are the look's (LOOKS). On the golden variant of a weapon
 * skin (`extras.golden`, tools/extract/src/models/golden.ts) the game's
 * golden branch runs between the sky and the rim, as in the uber shader:
 * the lit colour times (0.9, 0.6, 0.5) plus a yellow-gold glow that grows
 * towards the silhouette, at its steady strength (1.7). The viewer has no
 * shadow map, so the glow keeps its fully lit colour.
 */
function gameSurfaceChunk(look: GameLook): string {
	const { key, rim: rimLight, skyOverMid, toKey } = LOOKS[look];
	const rimChunk = rimLight
		? `
		vec3 rimHalf = normalize( ${glslVector(rimLight.inView)} +normalize( vViewPosition ) );
		float rim = clamp( ( dot( normal, rimHalf ) - 0.1 ) * -10.666667, 0.0, 1.6 );
		rim *= min( gameSpec * 1.5, 1.0 ) * clamp( gameHeight * 1.5, 0.0, 1.0 );
		gl_FragColor.rgb += ${glslColor(rimLight.color)} * rim;`
		: "";
	return `
	{
		float gameHeight = vGameHeight - gameGround;
		float keyFacing = dot( normal, ${glslVector(toKey)} );
		float keyRest = max( 0.5 + 0.6666667 * keyFacing, 0.0 ) - max( keyFacing, 0.0 );
		gl_FragColor.rgb += material.diffuseContribution * ${glslColor(key)} * keyRest;
		gl_FragColor.rgb += material.diffuseContribution * ${glslColor(skyOverMid)}
			* clamp( gameHeight * 0.14 - 0.03, 0.0, 0.8 );
		#ifdef GAME_GOLDEN
			float goldFacing = dot( normal, normalize( vViewPosition ) );
			vec3 gold = vec3( 1.9, 1.0, 0.3 ) * ( 1.0 - max( goldFacing * 1.3 - 0.3, 0.0 ) );
			#ifndef GAME_SOFT_OPACITY
				gold *= sqrt( gl_FragColor.a );
			#endif
			gl_FragColor.rgb = gl_FragColor.rgb * vec3( 0.9, 0.6, 0.5 ) + gold * gold * 1.7;
		#endif${rimChunk}
	}
	#include <tonemapping_fragment>`;
}

/** Shared by a model's materials. */
export interface GameSurface {
	/** World height of the model's feet. */
	ground: { value: number };
	/** Seconds; sliding textures move with it (uvScrollOf). */
	time: { value: number };
}

/** Draws one lit material with the game's light, shine, opacity and slide. */
function drawAsGame(
	material: Material,
	surface: GameSurface,
	look: GameLook,
	surfaceChunk: string
): void {
	const specularity = specularityOf(material);
	const golden = material.userData.golden === true;
	// The vertex colour holds data only (tools/extract materials.ts):
	// the game does not tint the colour by it, so neither does this.
	const untinted = material.userData.vertexTint === false;
	const soft = material.userData.softOpacity === true;
	const scroll = uvScrollOf(material);
	material.premultipliedAlpha = soft;
	// three.js keeps one program per set of defines.
	material.defines = {
		...material.defines,
		...(specularity.from === "texture" ? { GAME_SPECULAR_MAP: "" } : {}),
		...(specularity.from === "vertex" ? { GAME_SPECULAR_VERTEX: "" } : {}),
		...(golden ? { GAME_GOLDEN: "" } : {}),
		...(untinted ? { GAME_UNTINTED: "" } : {}),
		...(soft ? { GAME_SOFT_OPACITY: "" } : {}),
		...(scroll ? { GAME_SCROLL: "" } : {}),
	};
	material.onBeforeCompile = (shader) => {
		shader.uniforms.gameSpecular = { value: specularity.value };
		shader.uniforms.gameGround = surface.ground;
		shader.uniforms.gameTime = surface.time;
		shader.uniforms.gameScroll = { value: scroll ?? new Vector2() };
		shader.vertexShader = shader.vertexShader
			.replace("void main() {", SURFACE_VERTEX_DECLARE)
			.replace("#include <uv_vertex>", SURFACE_VERTEX_UV)
			.replace("#include <project_vertex>", SURFACE_VERTEX_BODY);
		shader.fragmentShader = shader.fragmentShader
			.replace("void main() {", SURFACE_FRAGMENT_DECLARE)
			.replace("#include <color_fragment>", SURFACE_VERTEX_COLOUR)
			.replace("#include <metalnessmap_fragment>", SURFACE_SPECULARITY)
			.replace("#include <lights_physical_fragment>", SURFACE_SHINE)
			.replace("#include <lights_fragment_maps>", SURFACE_REFLECTION)
			.replace("#include <tonemapping_fragment>", surfaceChunk)
			.replace("#include <premultiplied_alpha_fragment>", SURFACE_SOFT_OPACITY);
	};
	material.customProgramCacheKey = () =>
		`game-surface-${look}-${specularity.from}${golden ? "-golden" : ""}${untinted ? "-untinted" : ""}`;
	material.needsUpdate = true;
}

/**
 * Gives every lit material of a model the game's wrapped key light, sky
 * height, shine and rim, its soft see-through parts and its sliding
 * textures; set `ground` to the height of the model's feet and move `time`.
 */
export function addGameSurface(
	root: Object3D,
	look: GameLook = "bestiary"
): GameSurface {
	const surface: GameSurface = { ground: { value: 0 }, time: { value: 0 } };
	const surfaceChunk = gameSurfaceChunk(look);
	root.traverse((node) => {
		const { material } = node as Partial<{ material: Material | Material[] }>;
		for (const each of [material ?? []].flat()) {
			if ((each as Partial<MeshStandardMaterial>).isMeshStandardMaterial) {
				drawAsGame(each, surface, look, surfaceChunk);
			}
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
	key.position.copy(LOOKS[look].toKey);
	key.target.position.set(0, 0, 0);
	camera.add(key, key.target);
	scene.add(camera);
	const probe = new LightProbe(bounceHarmonics(Math.PI, look), 1);
	scene.add(probe);
}
