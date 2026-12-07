import {
	ACESFilmicToneMapping,
	AnimationMixer,
	Box3,
	DirectionalLight,
	HemisphereLight,
	type Object3D,
	PerspectiveCamera,
	PMREMGenerator,
	Scene,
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
const FIT_MARGIN = 1;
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

/** Fits the model's bounding box in view from the start angle. */
function frame(
	root: Object3D,
	camera: PerspectiveCamera
): { center: Vector3; distance: number } {
	const box = new Box3().setFromObject(root, true);
	const size = box.getSize(new Vector3());
	const center = box.getCenter(new Vector3());
	const radius = Math.max(size.x, size.y, size.z) / 2;
	const distance =
		(radius / Math.tan((FIELD_OF_VIEW * Math.PI) / 360)) * FIT_MARGIN;
	camera.near = distance / 100;
	camera.far = distance * 100;
	camera.position.set(
		center.x + Math.sin(START_ANGLE) * distance,
		center.y + distance * CAMERA_LIFT,
		center.z + Math.cos(START_ANGLE) * distance
	);
	camera.lookAt(center);
	camera.updateProjectionMatrix();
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
