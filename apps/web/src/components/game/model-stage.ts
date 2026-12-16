import {
	AnimationMixer,
	Bone,
	Box3,
	LoadingManager,
	Matrix4,
	type Mesh,
	type Object3D,
	PerspectiveCamera,
	Scene,
	Skeleton,
	type SkinnedMesh,
	SRGBColorSpace,
	Vector2,
	Vector3,
	WebGLRenderer,
} from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {
	type GLTF,
	GLTFLoader,
} from "three/examples/jsm/loaders/GLTFLoader.js";

import {
	addChaosSkin,
	type ChaosSkin,
	hasChaosSkin,
	loadChaosDots,
	setChaosScreen,
} from "./chaos-skin";
import {
	addGameLight,
	addGameSurface,
	GAME_FIELD_OF_VIEW,
	type GameSurface,
	gameToneMapping,
	lookOf,
} from "./game-light";

/**
 * The one camera, light and pose rule for a creature model. The live viewer
 * (model-scene.ts) and the build-time still step (model-still.ts, driven by
 * tools/extract/src/stills) both stage a model here, so a still and the live
 * model that replaces it on hover line up exactly.
 */

/** The game's bestiary camera (game-light.ts). */
export const FIELD_OF_VIEW = GAME_FIELD_OF_VIEW;
/**
 * Camera height above the model's centre, as a share of the distance; the
 * game's bestiary camera looks down at about the same angle.
 */
const CAMERA_LIFT = 0.18;
/** Share of the view the model's box fills. */
const FILL = 0.9;
/** Camera angles fitted, so the view follows the model as it turns. */
const TURNS = 24;
/** A view this close to square frames the model as its still does. */
const SQUARE = 0.05;
/** Refinements of the camera distance; the third is within a pixel. */
const FIT_STEPS = 4;
/** The game's characters face the camera at a slight angle. */
const START_ANGLE = 0.45;
/**
 * Point of the idle clip that a still and a model at rest show, as a share
 * of the clip; the bind pose can be stiff. The live model starts its idle
 * from here, so the swap from the still does not jump.
 */
const REST_POSE = 0.25;

export interface StagedModel {
	/** The posed model's box, which every view is fitted to. */
	box: Box3;
	camera: PerspectiveCamera;
	/** Centre of the model and the camera's distance from it. */
	center: Vector3;
	/** The chaos skin's uniforms, for a chaos (shardboss) model. */
	chaos?: ChaosSkin;
	distance: number;
	/** Idle clip player; undefined for a model without a clip. */
	mixer?: AnimationMixer;
	/** Points of the posed model's surface, which the live viewer fits. */
	points: Vector3[];
	root: Object3D;
	scene: Scene;
	/** What the model's materials share: its feet, and the time of its sliding textures. */
	surface: GameSurface;
}

export interface RendererOptions {
	/** Keep the drawn frame readable after the draw (the still step). */
	keepFrame?: boolean;
}

/** Transparent canvas, so the plate behind it shows (bg-moco-night). */
export function createRenderer(options: RendererOptions = {}): WebGLRenderer {
	const renderer = new WebGLRenderer({
		alpha: true,
		antialias: true,
		powerPreference: "low-power",
		preserveDrawingBuffer: options.keepFrame ?? false,
	});
	renderer.outputColorSpace = SRGBColorSpace;
	renderer.toneMapping = gameToneMapping();
	renderer.setClearColor(0x00_00_00, 0);
	return renderer;
}

/** Highest joint number a skinned mesh's vertices use. */
function highestJoint(mesh: SkinnedMesh): number {
	const joints = mesh.geometry.getAttribute("skinIndex");
	let highest = -1;
	for (let index = 0; index < (joints?.array.length ?? 0); index += 1) {
		highest = Math.max(highest, Number(joints?.array[index]));
	}
	return highest;
}

/** A joint that stays at its bind place, so its vertices keep their rest shape. */
function restingBone(root: Object3D, inverse: Matrix4): Bone {
	const bone = new Bone();
	new Matrix4()
		.copy(inverse)
		.invert()
		.decompose(bone.position, bone.quaternion, bone.scale);
	root.add(bone);
	return bone;
}

/**
 * A few rigs have vertices bound to joints their skin does not list (3 of
 * the 232 models of 14.4.0: the merging slime boss, the heat generator, the
 * bodyguard), which three.js can neither pose nor draw. Those joints are
 * added as resting joints, so the parts they move keep their rest shape.
 */
function fillMissingBones(root: Object3D): void {
	const meshes: SkinnedMesh[] = [];
	root.traverse((node) => {
		if ((node as Partial<SkinnedMesh>).isSkinnedMesh) {
			meshes.push(node as SkinnedMesh);
		}
	});
	for (const mesh of meshes) {
		const { boneInverses, bones } = mesh.skeleton;
		const count = Math.max(bones.length, highestJoint(mesh) + 1);
		const complete = bones.length === count && bones.every(Boolean);
		if (complete) {
			continue;
		}
		const inverses = Array.from(
			{ length: count },
			(_, index) => boneInverses[index] ?? new Matrix4()
		);
		const filled = inverses.map(
			(inverse, index) => bones[index] ?? restingBone(root, inverse)
		);
		mesh.bind(new Skeleton(filled, inverses), mesh.bindMatrix);
	}
}

const placeCamera = (
	camera: PerspectiveCamera,
	center: Vector3,
	distance: number,
	angle = START_ANGLE
): void => {
	camera.near = distance / 100;
	camera.far = distance * 100;
	camera.position.set(
		center.x + Math.sin(angle) * distance,
		center.y + distance * CAMERA_LIFT,
		center.z + Math.cos(angle) * distance
	);
	camera.lookAt(center);
	camera.updateProjectionMatrix();
	camera.updateMatrixWorld(true);
};

/** The box's eight corners. */
function corners(box: Box3): Vector3[] {
	const points: Vector3[] = [];
	for (const x of [box.min.x, box.max.x]) {
		for (const y of [box.min.y, box.max.y]) {
			for (const z of [box.min.z, box.max.z]) {
				points.push(new Vector3(x, y, z));
			}
		}
	}
	return points;
}

/**
 * Up to this many of each mesh's posed points are kept for the live
 * viewer's fit; enough for the outline to be within a pixel or two.
 */
const OUTLINE_POINTS = 1500;

/**
 * Points of the posed model's surface, skinning included. A long or
 * sprawling model (a chaos hound with its tail) fills only part of its box
 * from most angles, so the live viewer fits these instead of the box.
 */
function outline(root: Object3D): Vector3[] {
	const points: Vector3[] = [];
	root.traverse((node) => {
		const mesh = node as Partial<Mesh>;
		const position = mesh.geometry?.getAttribute("position");
		if (!(mesh.isMesh && position)) {
			return;
		}
		const step = Math.max(1, Math.ceil(position.count / OUTLINE_POINTS));
		for (let index = 0; index < position.count; index += step) {
			const point = (mesh as Mesh).getVertexPosition(index, new Vector3());
			points.push(point.applyMatrix4(node.matrixWorld));
		}
	});
	return points;
}

/** How far out of the view (1 is its edge) the points reach. */
function reach(points: readonly Vector3[], camera: PerspectiveCamera): number {
	let widest = 0;
	const seen = new Vector3();
	for (const point of points) {
		seen.copy(point).project(camera);
		widest = Math.max(widest, Math.abs(seen.x), Math.abs(seen.y));
	}
	return widest;
}

/**
 * Distance at which the points, seen from `angle`, reach `fill` of the
 * camera's view (its aspect included). Moves the camera.
 */
function fitAt(
	box: Box3,
	points: readonly Vector3[],
	camera: PerspectiveCamera,
	angle: number,
	fill: number
): number {
	const size = box.getSize(new Vector3());
	const center = box.getCenter(new Vector3());
	const radius = Math.max(size.x, size.y, size.z) / 2;
	let distance = radius / Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
	for (let step = 0; step < FIT_STEPS; step += 1) {
		placeCamera(camera, center, distance, angle);
		distance *= reach(points, camera) / fill;
	}
	return distance;
}

/**
 * The one framing rule: from the start angle, the camera backs off until
 * the posed model's box fills FILL of a square view, so every model sits
 * the same way in its card and none is cut at the edge.
 */
function frame(
	box: Box3,
	camera: PerspectiveCamera
): { center: Vector3; distance: number } {
	const center = box.getCenter(new Vector3());
	const distance = fitAt(box, corners(box), camera, START_ANGLE, FILL);
	placeCamera(camera, center, distance);
	return { center, distance };
}

/**
 * Camera distances for a view of this aspect (width over height), one per
 * turn of the model, the first facing it head on: at each the model itself
 * (its outline, not its box) fills FILL of the view, so a long model fills
 * its viewer like a tall one from every side, and turnDistance follows them
 * as it turns. A near square view keeps the still's one distance, so the
 * live model replaces its still without a jump. Sets the camera's aspect;
 * leaves its place to the caller.
 */
export function fitTurns(stage: StagedModel, aspect: number): number[] {
	stage.camera.aspect = aspect;
	stage.camera.updateProjectionMatrix();
	if (Math.abs(aspect - 1) < SQUARE) {
		return [stage.distance];
	}
	const probe = new PerspectiveCamera(FIELD_OF_VIEW, aspect);
	const { box, points } = stage;
	return Array.from({ length: TURNS }, (_, turn) =>
		fitAt(box, points, probe, (turn * 2 * Math.PI) / TURNS, FILL)
	);
}

/** The fitted distance at a turn angle, between the two nearest fits. */
export function turnDistance(fits: readonly number[], angle: number): number {
	const count = fits.length;
	const at = ((((angle / (2 * Math.PI)) * count) % count) + count) % count;
	const low = Math.floor(at) % count;
	const share = at - Math.floor(at);
	const from = fits[low] ?? 0;
	const to = fits[(low + 1) % count] ?? from;
	return from + (to - from) * share;
}

/** Tells the chaos skin how tall the drawing buffer is. */
export function fitChaosScreen(
	stage: StagedModel,
	renderer: WebGLRenderer
): void {
	if (stage.chaos) {
		setChaosScreen(stage.chaos, renderer.getDrawingBufferSize(new Vector2()).y);
	}
}

/**
 * Loads a glb from a URL (the viewer) or from its bytes (the still step).
 * three.js draws a model without a texture it could not read and only says
 * so in the console; `onTextureError` hears of it.
 */
export function loadModel(
	source: string | ArrayBuffer,
	onTextureError?: () => void
): Promise<GLTF> {
	const manager = new LoadingManager();
	manager.onError = (url) => {
		// The manager also hears of the glb itself, which rejects below.
		if (url !== source) {
			onTextureError?.();
		}
	};
	const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
	return typeof source === "string"
		? loader.loadAsync(source)
		: loader.parseAsync(source, "");
}

/**
 * Lights, poses and frames a loaded model; a chaos model gets the game's
 * chaos skin instead of the light (chaos-skin.ts).
 */
export async function stageModel(
	renderer: WebGLRenderer,
	gltf: GLTF
): Promise<StagedModel> {
	const scene = new Scene();
	const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.01, 1000);
	const root = gltf.scene;
	const look = lookOf(root);
	addGameLight(renderer, scene, camera, look);
	fillMissingBones(root);
	const surface = addGameSurface(root, look);
	const chaos = hasChaosSkin(root)
		? addChaosSkin(root, await loadChaosDots(root))
		: undefined;
	scene.add(root);
	const [clip] = gltf.animations;
	const mixer = clip ? new AnimationMixer(root) : undefined;
	if (mixer && clip) {
		mixer.clipAction(clip).play();
		mixer.update(clip.duration * REST_POSE);
	}
	root.updateMatrixWorld(true);
	const box = new Box3().setFromObject(root, true);
	surface.ground.value = box.min.y;
	const framed = frame(box, camera);
	const points = outline(root);
	if (points.length === 0) {
		points.push(...corners(box));
	}
	const stage = {
		box,
		camera,
		chaos,
		mixer,
		points,
		root,
		scene,
		surface,
		...framed,
	};
	if (chaos) {
		chaos.ground.value = box.min.y;
		fitChaosScreen(stage, renderer);
	}
	return stage;
}

interface Disposable {
	dispose: () => void;
}

const isTexture = (value: unknown): value is Disposable =>
	typeof value === "object" &&
	value !== null &&
	(value as { isTexture?: boolean }).isTexture === true;

/**
 * Frees the model's meshes, materials, textures and the scene light map, so
 * a list that turns many models live one after the other does not grow.
 */
export function disposeStage(stage: StagedModel): void {
	stage.mixer?.stopAllAction();
	stage.root.traverse((node) => {
		const mesh = node as Partial<{
			geometry: Disposable;
			material: Disposable | Disposable[];
		}>;
		mesh.geometry?.dispose();
		for (const material of [mesh.material ?? []].flat()) {
			for (const value of Object.values(material)) {
				if (isTexture(value)) {
					value.dispose();
				}
			}
			material.dispose();
		}
	});
	stage.scene.environment?.dispose();
}
