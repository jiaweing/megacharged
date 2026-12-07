import {
	ACESFilmicToneMapping,
	AnimationMixer,
	Bone,
	Box3,
	DirectionalLight,
	HemisphereLight,
	Matrix4,
	type Object3D,
	PerspectiveCamera,
	PMREMGenerator,
	Scene,
	Skeleton,
	type SkinnedMesh,
	SRGBColorSpace,
	Vector3,
	WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {
	type GLTF,
	GLTFLoader,
} from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * The one camera, light and pose rule for a creature model. The live viewer
 * (model-scene.ts) and the build-time still step (model-still.ts, driven by
 * tools/extract/src/stills) both stage a model here, so a still and the live
 * model that replaces it on hover line up exactly.
 */

export const FIELD_OF_VIEW = 30;
/** Camera height above the model's centre, as a share of the distance. */
const CAMERA_LIFT = 0.18;
/** Share of the square view the model's box fills. */
const FILL = 0.9;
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
	camera: PerspectiveCamera;
	/** Centre of the model and the camera's distance from it. */
	center: Vector3;
	distance: number;
	/** Idle clip player; undefined for a model without a clip. */
	mixer?: AnimationMixer;
	root: Object3D;
	scene: Scene;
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
	renderer.toneMapping = ACESFilmicToneMapping;
	renderer.setClearColor(0x00_00_00, 0);
	return renderer;
}

function litScene(renderer: WebGLRenderer): Scene {
	const scene = new Scene();
	const environment = new PMREMGenerator(renderer);
	scene.environment = environment.fromScene(
		new RoomEnvironment(),
		0.04
	).texture;
	environment.dispose();
	scene.add(new HemisphereLight(0xff_ff_ff, 0x55_33_77, 1.2));
	const sun = new DirectionalLight(0xff_ff_ff, 2);
	sun.position.set(2, 4, 3);
	scene.add(sun);
	return scene;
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
	distance: number
): void => {
	camera.near = distance / 100;
	camera.far = distance * 100;
	camera.position.set(
		center.x + Math.sin(START_ANGLE) * distance,
		center.y + distance * CAMERA_LIFT,
		center.z + Math.cos(START_ANGLE) * distance
	);
	camera.lookAt(center);
	camera.updateProjectionMatrix();
	camera.updateMatrixWorld(true);
};

/** How far out of the square view (1 is its edge) the box's corners reach. */
function reach(box: Box3, camera: PerspectiveCamera): number {
	let widest = 0;
	for (const x of [box.min.x, box.max.x]) {
		for (const y of [box.min.y, box.max.y]) {
			for (const z of [box.min.z, box.max.z]) {
				const corner = new Vector3(x, y, z).project(camera);
				widest = Math.max(widest, Math.abs(corner.x), Math.abs(corner.y));
			}
		}
	}
	return widest;
}

/**
 * The one framing rule: from the start angle, the camera backs off until
 * the posed model's box fills FILL of a square view, so every model sits
 * the same way in its card and none is cut at the edge.
 */
function frame(
	root: Object3D,
	camera: PerspectiveCamera
): { center: Vector3; distance: number } {
	const box = new Box3().setFromObject(root, true);
	const size = box.getSize(new Vector3());
	const center = box.getCenter(new Vector3());
	const radius = Math.max(size.x, size.y, size.z) / 2;
	let distance = radius / Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
	for (let step = 0; step < FIT_STEPS; step += 1) {
		placeCamera(camera, center, distance);
		distance *= reach(box, camera) / FILL;
	}
	placeCamera(camera, center, distance);
	return { center, distance };
}

const loader = (): GLTFLoader =>
	new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/** Loads a glb from a URL (the viewer) or from its bytes (the still step). */
export function loadModel(source: string | ArrayBuffer): Promise<GLTF> {
	return typeof source === "string"
		? loader().loadAsync(source)
		: loader().parseAsync(source, "");
}

/** Lights, poses and frames a loaded model. */
export function stageModel(renderer: WebGLRenderer, gltf: GLTF): StagedModel {
	const scene = litScene(renderer);
	const root = gltf.scene;
	fillMissingBones(root);
	scene.add(root);
	const [clip] = gltf.animations;
	const mixer = clip ? new AnimationMixer(root) : undefined;
	if (mixer && clip) {
		mixer.clipAction(clip).play();
		mixer.update(clip.duration * REST_POSE);
	}
	root.updateMatrixWorld(true);
	const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.01, 1000);
	return { camera, mixer, root, scene, ...frame(root, camera) };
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
