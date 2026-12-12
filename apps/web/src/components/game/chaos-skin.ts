import {
	type Material,
	type MeshStandardMaterial,
	type Object3D,
	RepeatWrapping,
	type Texture,
	TextureLoader,
	Vector2,
} from "three";

import { CHAOSGOLD_DOTS_URL } from "./chaosgold-dots";
import { SHARDBOSS_DOTS_URL } from "./shardboss-dots";

/**
 * The chaos skin: the game draws every chaos variant (and the portal ones)
 * with its "shardboss" shader, a starfield over a dark body that brightens
 * towards the silhouette, with a yellow to cyan rim. It takes no light, so
 * the bestiary's key and rim lights (game-light.ts) play no part.
 *
 * This is that shader (shaders/shardboss.frag.shader of 14.4.0, read from
 * its SPIR-V), on the materials the models step marks with
 * `extras.shardboss` (tools/extract/src/models/shardboss.ts):
 *
 *   t   = height + (1 - facing) + dots + shift
 *   rgb = mix(low, high, t²)², then the rim colour where
 *         facing - dots · k - shift < edge
 *
 * where facing is how far the surface faces the camera, height (projMode 1)
 * runs from 1 at the ground to 0.5 two units up, dots are two samples of the
 * star texture taken in screen space and drifting up over time, and shift
 * is the vertex's own shift of t (the cape of the chaos portal boss). The
 * game reads the screen at 0.002 per pixel of a phone screen; here the span
 * of the view is fixed instead, so a still and a large viewer show the same
 * stars on the model. A model without the mark keeps the plain colours the
 * models step gave it.
 *
 * projMode 3 is the shader's gold branch: it reads the gold dots
 * (chaosgold-dots.ts), whose red and green channels differ, where the chaos
 * and portal branches read the grey stars. The golden variant of a weapon
 * skin is not drawn by this shader (game-light.ts).
 */

/** Marked by the models step on each shardboss material. */
interface ShardbossExtras {
	projMode: number;
	vertexShift: boolean;
}

/** Height of the view in the game's screen units (0.002 per phone pixel). */
const SCREEN_SPAN = 1.1;

/** Uniforms every chaos material of one model shares. */
export interface ChaosSkin {
	/** World height of the model's feet. */
	ground: { value: number };
	/** x: screen units per pixel, y: drawing buffer height in pixels. */
	screen: { value: Vector2 };
	/** Seconds; the stars drift with it (the game takes it modulo 60). */
	time: { value: number };
}

const shardbossOf = (material: Material): ShardbossExtras | undefined => {
	const extras = material.userData.shardboss as
		| Partial<ShardbossExtras>
		| undefined;
	return typeof extras?.projMode === "number"
		? { projMode: extras.projMode, vertexShift: extras.vertexShift === true }
		: undefined;
};

/** Every material of the model that the game draws with shardboss. */
function chaosMaterials(
	root: Object3D
): [MeshStandardMaterial, ShardbossExtras][] {
	const found: [MeshStandardMaterial, ShardbossExtras][] = [];
	root.traverse((node) => {
		const { material } = node as Partial<{ material: Material | Material[] }>;
		for (const each of [material ?? []].flat()) {
			const extras = shardbossOf(each);
			if (
				extras &&
				(each as Partial<MeshStandardMaterial>).isMeshStandardMaterial
			) {
				found.push([each as MeshStandardMaterial, extras]);
			}
		}
	});
	return found;
}

export const hasChaosSkin = (root: Object3D): boolean =>
	chaosMaterials(root).length > 0;

/** projMode of the gold branch, the one that reads the gold dots. */
export const GOLD_MODE = 3;

/** The two dot textures a chaos model may need. */
export interface ChaosDots {
	gold: Texture;
	stars: Texture;
}

const loadDots = (url: string): Promise<Texture> =>
	new TextureLoader().loadAsync(url).then((map) => {
		map.wrapS = RepeatWrapping;
		map.wrapT = RepeatWrapping;
		return map;
	});

let stars: Promise<Texture> | undefined;
let gold: Promise<Texture> | undefined;

/**
 * The dot textures, each decoded once per page and only when a model of
 * the page uses it.
 */
export async function loadChaosDots(root: Object3D): Promise<ChaosDots> {
	const modes = new Set(
		chaosMaterials(root).map(([, extras]) => extras.projMode)
	);
	const golden = modes.has(GOLD_MODE);
	const starry = [...modes].some((mode) => mode !== GOLD_MODE);
	if (starry) {
		stars ??= loadDots(SHARDBOSS_DOTS_URL);
	}
	if (golden) {
		gold ??= loadDots(CHAOSGOLD_DOTS_URL);
	}
	const [starMap, goldMap] = await Promise.all([
		starry && stars ? stars : undefined,
		golden && gold ? gold : undefined,
	]);
	const any = (starMap ?? goldMap) as Texture;
	return { gold: goldMap ?? any, stars: starMap ?? any };
}

const VERTEX_DECLARE = `
varying vec3 vShardWorld;
#ifdef SHARD_SHIFT
	attribute float _shift;
	varying float vShardShift;
#endif
void main() {`;

const VERTEX_BODY = `#include <project_vertex>
	vShardWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
	#ifdef SHARD_SHIFT
		vShardShift = _shift;
	#endif`;

const FRAGMENT_DECLARE = `
uniform sampler2D shardDots;
uniform float shardTime;
uniform vec2 shardScreen;
uniform float shardGround;
varying vec3 vShardWorld;
#ifdef SHARD_SHIFT
	varying float vShardShift;
#endif
void main() {`;

/*
 * The three branches of the game shader by projMode (1: chaos, violet;
 * 2: portal, deep blue; 3: gold). The game is z-up; here up is y, so the
 * game's v_pos.z is the height above the feet and its normal.z is y.
 */
const FRAGMENT_BODY = `
	{
		vec3 shardNormal = inverseTransformDirection( normal, viewMatrix );
		float facing = max( dot( normal, normalize( vViewPosition ) ), 0.0 );
		float clock = mod( shardTime, 60.0 );
		vec2 screen = vec2( gl_FragCoord.x, shardScreen.y - gl_FragCoord.y ) * shardScreen.x;
		float height = vShardWorld.y - shardGround;
		#ifdef SHARD_SHIFT
			float shift = vShardShift;
		#else
			float shift = 0.0;
		#endif
		vec3 shard = vec3( 1.0 );
		#if SHARD_MODE == 1
			float dots = texture2D( shardDots, screen * 1.5 + vec2( 0.0, clock * 0.1 ) ).r
				+ texture2D( shardDots, screen * 2.5 + vec2( 0.0, clock * 0.063 ) ).r;
			float t = max( 1.0 - min( height * 0.25, 0.5 ), 0.0 ) + ( 1.0 - facing ) + dots + shift;
			shard = mix( vec3( 0.02, 0.0, 0.05 ), vec3( 0.55, 0.0, 0.95 ), vec3( t * t ) );
			shard *= shard;
			shard = mix( shard, mix( vec3( 1.0, 0.9, 0.0 ), vec3( 0.0, 0.5, 1.0 ), vec3( shardNormal.x * 0.5 + 0.5 ) ),
				vec3( clamp( ( facing - dots * 0.8 - shift - 0.4 ) * -10.0, 0.0, 1.0 ) ) );
		#elif SHARD_MODE == 2
			float slow = 0.43 * clock;
			float across = vShardWorld.x * 2.0;
			float dots = texture2D( shardDots, screen * 1.5 + vec2( sin( clock - 0.3 + height ) * 0.01, sin( slow - 0.3 + across ) * 0.02 ) + vec2( 0.0, clock * 0.08 ) ).r
				+ texture2D( shardDots, screen * 2.5 + vec2( sin( clock + height ) * 0.08, sin( slow + across ) * 0.05 ) + vec2( 0.0, clock * 0.06 ) ).r;
			float t = 1.0 - facing * facing + dots + shift;
			shard = mix( vec3( 0.0, 0.0, 0.03 ), vec3( 0.4, 0.3, 0.85 ), vec3( t * t ) );
			shard *= shard;
			shard = mix( shard, mix( vec3( 0.85, 0.5, 0.0 ), vec3( 0.9, 0.0, 0.55 ), vec3( shardNormal.x * 0.5 + 0.5 ) ),
				vec3( clamp( ( facing - dots * 0.65 - shift - 0.35 ) * -20.0, 0.0, 1.0 ) ) );
		#elif SHARD_MODE == 3
			vec2 sink = vec2( 0.0, shardNormal.y * shardNormal.y * -0.11 );
			vec2 pair = texture2D( shardDots, screen * 0.5 + sink + vec2( 0.0, clock * 0.1 ) ).rg
				+ texture2D( shardDots, screen * 1.2 + sink * 1.8 + vec2( 0.0, clock * 0.07 ) ).rg;
			float dots = pair.x + pair.y * abs( sin( clock * 4.0 - height * 4.0 ) );
			float t = 1.0 - pow( facing, 2.5 ) + dots + shift;
			shard = mix( vec3( 0.26, 0.09, 0.01 ), vec3( 0.85, 0.4, 0.1 ), vec3( t * t ) );
			shard *= shard;
			shard = mix( shard, mix( vec3( 1.2, 0.1, 0.03 ), vec3( 1.1, 0.8, 0.4 ), vec3( shardNormal.y * 0.5 + 0.5 ) ),
				vec3( clamp( ( facing - dots * 0.8 - shift - 0.4 ) * -10.0, 0.0, 1.0 ) ) );
		#endif
		gl_FragColor.rgb = shard;
	}
	#include <tonemapping_fragment>`;

/** Screen units per pixel for a drawing buffer this many pixels high. */
export function setChaosScreen(skin: ChaosSkin, bufferHeight: number): void {
	skin.screen.value.set(SCREEN_SPAN / Math.max(bufferHeight, 1), bufferHeight);
}

/**
 * Gives every shardboss material of the model the game's chaos shader;
 * returns the shared uniforms, or undefined for a model without one.
 */
export function addChaosSkin(
	root: Object3D,
	dots: ChaosDots
): ChaosSkin | undefined {
	const materials = chaosMaterials(root);
	if (materials.length === 0) {
		return;
	}
	const skin: ChaosSkin = {
		ground: { value: 0 },
		screen: { value: new Vector2(SCREEN_SPAN / 512, 512) },
		time: { value: 0 },
	};
	for (const [material, extras] of materials) {
		const map = extras.projMode === GOLD_MODE ? dots.gold : dots.stars;
		material.defines = {
			...material.defines,
			SHARD_MODE: extras.projMode,
			...(extras.vertexShift ? { SHARD_SHIFT: "" } : {}),
		};
		material.onBeforeCompile = (shader) => {
			shader.uniforms.shardDots = { value: map };
			shader.uniforms.shardTime = skin.time;
			shader.uniforms.shardScreen = skin.screen;
			shader.uniforms.shardGround = skin.ground;
			shader.vertexShader = shader.vertexShader
				.replace("void main() {", VERTEX_DECLARE)
				.replace("#include <project_vertex>", VERTEX_BODY);
			shader.fragmentShader = shader.fragmentShader
				.replace("void main() {", FRAGMENT_DECLARE)
				.replace("#include <tonemapping_fragment>", FRAGMENT_BODY);
		};
		material.customProgramCacheKey = () =>
			`shardboss-${extras.projMode}-${extras.vertexShift}`;
		material.needsUpdate = true;
	}
	return skin;
}
