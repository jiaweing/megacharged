import {
	type EffectSheet,
	type Emitter,
	readEmitters,
	readPictures,
} from "@mocodb/game-data/model-effects";
import {
	BufferAttribute,
	CustomBlending,
	DynamicDrawUsage,
	InstancedBufferAttribute,
	InstancedBufferGeometry,
	LinearFilter,
	Mesh,
	type Object3D,
	OneFactor,
	OneMinusSrcAlphaFactor,
	type Scene,
	ShaderMaterial,
	Texture,
	Vector2,
	Vector3,
} from "three";

import { ParticleEmitter, rateShare } from "./particle-emitter";

/**
 * Draws the particle effects the models step stored with a model
 * (@mocodb/game-data/model-effects), such as the glow around an orb. Loaded
 * by particle-loader.ts only for a model that has some, and only when motion
 * is wanted. One draw call per emitter: flat pictures that face the camera.
 */

export interface Particles {
	dispose: () => void;
	/** Moves the particles on; call it after the bones moved. */
	step: (seconds: number) => void;
}

/** A square of side 1 around the particle, drawn once per particle. */
const CORNERS = new Float32Array([
	-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0,
]);
const TRIANGLES = [0, 1, 2, 0, 2, 3];

/*
 * place: the particle's world position and height; look: its opacity and
 * the column and row of its frame. The inset keeps the smooth sampling from
 * reaching into the next frame.
 */
const VERTEX = `
attribute vec4 place;
attribute vec3 look;
uniform vec2 cells;
uniform vec2 inset;
uniform float aspect;
varying vec2 vAt;
varying float vAlpha;
void main() {
	vec4 seen = viewMatrix * vec4( place.xyz, 1.0 );
	seen.xy += position.xy * vec2( aspect, 1.0 ) * place.w;
	gl_Position = projectionMatrix * seen;
	vec2 corner = vec2( position.x + 0.5, 0.5 - position.y );
	vAt = ( look.yz + mix( inset, 1.0 - inset, corner ) ) / cells;
	vAlpha = look.x;
}`;

/*
 * The picture's colours are already multiplied by its alpha. What is left of
 * the background is one minus the alpha written, so an alpha of 0 adds light.
 */
const FRAGMENT = `
uniform sampler2D picture;
uniform vec3 tint;
uniform float cover;
varying vec2 vAt;
varying float vAlpha;
void main() {
	vec4 seen = texture2D( picture, vAt ) * vAlpha;
	gl_FragColor = vec4( seen.rgb * tint, seen.a * cover );
}`;

async function loadPicture({ webp }: EffectSheet): Promise<Texture> {
	const bytes = Uint8Array.from(atob(webp), (byte) => byte.charCodeAt(0));
	const bitmap = await createImageBitmap(
		new Blob([bytes], { type: "image/webp" }),
		{ premultiplyAlpha: "premultiply" }
	);
	const texture = new Texture(bitmap);
	texture.flipY = false;
	texture.generateMipmaps = false;
	texture.minFilter = LinearFilter;
	texture.needsUpdate = true;
	return texture;
}

function freePicture(texture: Texture): void {
	texture.dispose();
	(texture.image as ImageBitmap).close();
}

/** Loads every picture, or none: what did load is freed when one fails. */
async function loadPictures(sheets: EffectSheet[]): Promise<Texture[]> {
	const results = await Promise.allSettled(sheets.map(loadPicture));
	const textures = results.flatMap((result) =>
		result.status === "fulfilled" ? [result.value] : []
	);
	const failed = results.find((result) => result.status === "rejected");
	if (failed) {
		textures.forEach(freePicture);
		throw failed.reason;
	}
	return textures;
}

function emitterMaterial(
	{ blend, color }: Emitter,
	{ columns, frames, height, width }: EffectSheet,
	picture: Texture
): ShaderMaterial {
	return new ShaderMaterial({
		blendDst: OneMinusSrcAlphaFactor,
		blending: CustomBlending,
		blendSrc: OneFactor,
		depthWrite: false,
		fragmentShader: FRAGMENT,
		toneMapped: false,
		transparent: true,
		uniforms: {
			aspect: { value: width / height },
			cells: { value: new Vector2(columns, Math.ceil(frames / columns)) },
			cover: { value: blend === "additive" ? 0 : 1 },
			inset: { value: new Vector2(0.5 / width, 0.5 / height) },
			picture: { value: picture },
			tint: { value: new Vector3(...color) },
		},
		vertexShader: VERTEX,
	});
}

/** One emitter in the scene; returns its step and its clean-up. */
function addEmitter(
	scene: Scene,
	bone: Object3D,
	emitter: Emitter,
	sheet: EffectSheet,
	picture: Texture,
	share: number
): Particles {
	const particles = new ParticleEmitter(emitter, sheet, share);
	const place = new InstancedBufferAttribute(
		new Float32Array(particles.capacity * 4),
		4
	).setUsage(DynamicDrawUsage);
	const look = new InstancedBufferAttribute(
		new Float32Array(particles.capacity * 3),
		3
	).setUsage(DynamicDrawUsage);
	const geometry = new InstancedBufferGeometry();
	geometry.setIndex(TRIANGLES);
	geometry.setAttribute("position", new BufferAttribute(CORNERS, 3));
	geometry.setAttribute("place", place);
	geometry.setAttribute("look", look);
	geometry.instanceCount = 0;
	const material = emitterMaterial(emitter, sheet, picture);
	const mesh = new Mesh(geometry, material);
	// The geometry's own bounds say nothing of where the particles are.
	mesh.frustumCulled = false;
	scene.add(mesh);
	return {
		dispose: () => {
			mesh.removeFromParent();
			geometry.dispose();
			material.dispose();
		},
		step: (seconds) => {
			bone.updateWorldMatrix(true, false);
			particles.step(seconds, bone.matrixWorld);
			particles.each(
				bone.matrixWorld,
				({ alpha, frame, position, size }, index) => {
					place.setXYZW(index, position.x, position.y, position.z, size);
					look.setXYZ(
						index,
						alpha,
						frame % sheet.columns,
						Math.floor(frame / sheet.columns)
					);
				}
			);
			geometry.instanceCount = particles.count;
			mesh.visible = particles.count > 0;
			place.needsUpdate = true;
			look.needsUpdate = true;
		},
	};
}

/**
 * Adds the model's particles to the scene, at most `budget` alive at once,
 * or returns undefined when the model has none that read. The meshes stand
 * next to the model, not in it, so its framing does not change.
 */
export async function addParticles(
	scene: Scene,
	root: Object3D,
	budget: number
): Promise<Particles | undefined> {
	const sheets = readPictures(root.userData.gameEffects)?.sheets ?? [];
	const found: { bone: Object3D; emitter: Emitter }[] = [];
	root.traverse((bone) => {
		for (const emitter of readEmitters(bone.userData.gameEffect, sheets)) {
			found.push({ bone, emitter });
		}
	});
	if (found.length === 0) {
		return;
	}
	const pictures = await loadPictures(sheets);
	const share = rateShare(
		found.map(({ emitter }) => emitter),
		budget
	);
	const emitters = found.map(({ bone, emitter }) =>
		addEmitter(
			scene,
			bone,
			emitter,
			sheets[emitter.sheet] as EffectSheet,
			pictures[emitter.sheet] as Texture,
			share
		)
	);
	return {
		dispose: () => {
			for (const emitter of emitters) {
				emitter.dispose();
			}
			pictures.forEach(freePicture);
		},
		step: (seconds) => {
			for (const emitter of emitters) {
				emitter.step(seconds);
			}
		},
	};
}
