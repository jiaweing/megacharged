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
	Timer,
	Vector3,
	WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * The 3D part of the model viewer, loaded on demand (model-viewer.tsx imports
 * this module only when a model is about to show), so three.js never lands in
 * the bundle of a page without a model.
 */

export interface SceneOptions {
	/** Play the idle clip and turn slowly; off for reduced motion. */
	motion: boolean;
}

export interface MountedScene {
	dispose: () => void;
	/** Pauses rendering while the viewer is off screen. */
	setVisible: (visible: boolean) => void;
}

const FIELD_OF_VIEW = 30;
const TURN_SPEED = 0.6;
/** Camera height above the model's centre, as a share of the distance. */
const CAMERA_LIFT = 0.18;
const FIT_MARGIN = 1;
/** The game's characters face the camera at a slight angle. */
const START_ANGLE = 0.45;
const MAX_PIXEL_RATIO = 2;

function frame(
	root: Object3D,
	camera: PerspectiveCamera,
	controls: OrbitControls
): void {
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
	camera.updateProjectionMatrix();
	controls.target.copy(center);
	controls.minDistance = distance * 0.45;
	controls.maxDistance = distance * 2;
	controls.update();
}

export async function mountModel(
	host: HTMLElement,
	url: string,
	options: SceneOptions
): Promise<MountedScene> {
	const renderer = new WebGLRenderer({
		alpha: true,
		antialias: true,
		powerPreference: "low-power",
	});
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
	renderer.outputColorSpace = SRGBColorSpace;
	renderer.toneMapping = ACESFilmicToneMapping;
	renderer.domElement.className = "size-full touch-pan-y";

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

	const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.01, 1000);
	const controls = new OrbitControls(camera, renderer.domElement);
	controls.enablePan = false;
	controls.enableDamping = true;
	controls.autoRotate = options.motion;
	controls.autoRotateSpeed = TURN_SPEED;

	const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
	let gltf: Awaited<ReturnType<GLTFLoader["loadAsync"]>>;
	try {
		gltf = await loader.loadAsync(url);
	} catch (error) {
		controls.dispose();
		renderer.dispose();
		throw error;
	}
	const root = gltf.scene;
	scene.add(root);
	const [clip] = gltf.animations;
	const mixer = clip ? new AnimationMixer(root) : undefined;
	if (mixer && clip) {
		mixer.clipAction(clip).play();
		// A still pose from the clip for reduced motion; the bind pose can be stiff.
		mixer.update(options.motion ? 0 : clip.duration * 0.25);
	}
	root.updateMatrixWorld(true);
	frame(root, camera, controls);

	const resize = () => {
		const { clientHeight, clientWidth } = host;
		if (clientWidth > 0 && clientHeight > 0) {
			renderer.setSize(clientWidth, clientHeight, false);
			camera.aspect = clientWidth / clientHeight;
			camera.updateProjectionMatrix();
		}
	};
	const observer = new ResizeObserver(resize);
	observer.observe(host);
	host.append(renderer.domElement);
	resize();

	const timer = new Timer();
	let visible = true;
	const tick = () => {
		timer.update();
		if (options.motion) {
			mixer?.update(timer.getDelta());
		}
		controls.update(timer.getDelta());
		renderer.render(scene, camera);
	};
	renderer.setAnimationLoop(tick);

	return {
		dispose: () => {
			renderer.setAnimationLoop(null);
			observer.disconnect();
			controls.dispose();
			mixer?.stopAllAction();
			root.traverse((node) => {
				const mesh = node as Partial<{
					geometry: { dispose: () => void };
					material: { dispose: () => void } | { dispose: () => void }[];
				}>;
				mesh.geometry?.dispose();
				for (const material of [mesh.material ?? []].flat()) {
					material.dispose();
				}
			});
			scene.environment?.dispose();
			renderer.dispose();
			renderer.domElement.remove();
		},
		setVisible: (next) => {
			if (next !== visible) {
				visible = next;
				renderer.setAnimationLoop(next ? tick : null);
				timer.reset();
			}
		},
	};
}
