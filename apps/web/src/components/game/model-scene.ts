import { Timer } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import {
	createRenderer,
	disposeStage,
	fitChaosScreen,
	fitView,
	loadModel,
	stageModel,
} from "./model-stage";

/**
 * The live part of the model viewer, loaded on demand (model-viewer.tsx and
 * the record cards import this module only when a model is about to show),
 * so three.js never lands in the bundle of a page or panel without one. The
 * camera, lights and pose come from model-stage.ts, the same rule the
 * build-time stills use.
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

const TURN_SPEED = 0.6;
const MAX_PIXEL_RATIO = 2;
const MIN_ZOOM = 0.45;
const MAX_ZOOM = 2;

export async function mountModel(
	host: HTMLElement,
	url: string,
	options: SceneOptions
): Promise<MountedScene> {
	const renderer = createRenderer();
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
	renderer.domElement.className = "size-full touch-pan-y";

	let gltf: Awaited<ReturnType<typeof loadModel>>;
	try {
		gltf = await loadModel(url);
	} catch (error) {
		renderer.dispose();
		renderer.forceContextLoss();
		throw error;
	}
	const stage = await stageModel(renderer, gltf);
	const { camera, center, distance, mixer, scene } = stage;

	const controls = new OrbitControls(camera, renderer.domElement);
	controls.enablePan = false;
	controls.enableDamping = true;
	controls.autoRotate = options.motion;
	controls.autoRotateSpeed = TURN_SPEED;
	controls.target.copy(center);
	controls.minDistance = distance * MIN_ZOOM;
	controls.maxDistance = distance * MAX_ZOOM;
	controls.update();

	/**
	 * Fits the model to the viewer's shape (model-stage.ts fitView), keeping
	 * the angle it is turned to.
	 */
	const resize = () => {
		const { clientHeight, clientWidth } = host;
		if (clientWidth > 0 && clientHeight > 0) {
			renderer.setSize(clientWidth, clientHeight, false);
			const fitted = fitView(stage, clientWidth / clientHeight);
			camera.position.sub(center).setLength(fitted).add(center);
			controls.minDistance = fitted * MIN_ZOOM;
			controls.maxDistance = fitted * MAX_ZOOM;
			controls.update();
			fitChaosScreen(stage, renderer);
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
			if (stage.chaos) {
				stage.chaos.time.value += timer.getDelta();
			}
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
			disposeStage(stage);
			renderer.dispose();
			// Frees the WebGL context now; a list opens and closes many in a row.
			renderer.forceContextLoss();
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
