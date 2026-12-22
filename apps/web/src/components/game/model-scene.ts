import { Timer } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import {
	createRenderer,
	disposeStage,
	fitChaosScreen,
	fitTurns,
	loadModel,
	stageModel,
	turnDistance,
} from "./model-stage";
import { startParticles } from "./particle-loader";

/**
 * The live part of the model viewer, loaded on demand (model-viewer.tsx and
 * the record cards import this module only when a model is about to show),
 * so three.js never lands in the bundle of a page or panel without one. The
 * camera, lights and pose come from model-stage.ts, the same rule the
 * build-time stills use.
 */

export interface SceneOptions {
	/** Play the idle clip and effects, and turn slowly; off for reduced motion. */
	motion: boolean;
	/** The browser took the WebGL context away (false) or gave it back (true). */
	onContext?: (alive: boolean) => void;
	/** A texture of the model did not load; the model is drawn without it. */
	onTextureError?: () => void;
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
/** A change of distance smaller than this share is rounding, not a zoom. */
const ZOOM_SLACK = 1e-4;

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
		gltf = await loadModel(url, options.onTextureError);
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
	controls.update();

	/** Fitted distances per turn (model-stage.ts fitTurns). */
	let fits = [distance];
	/** The visitor's own zoom on top of the fit (1 is fitted). */
	let zoom = 1;
	/** The distance the camera was last put at. */
	let placed = distance;

	/**
	 * Puts the camera at the fitted distance for the angle it is turned to,
	 * so the model fills the view from every side. A wheel or pinch zoom
	 * since the last frame is kept as the visitor's own zoom.
	 */
	const follow = () => {
		const now = camera.position.distanceTo(center);
		if (Math.abs(now / placed - 1) > ZOOM_SLACK) {
			zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (zoom * now) / placed));
		}
		placed = turnDistance(fits, controls.getAzimuthalAngle()) * zoom;
		camera.position.sub(center).setLength(placed).add(center);
	};

	/** Fits the model to the viewer's shape, keeping its turn and zoom. */
	const resize = () => {
		const { clientHeight, clientWidth } = host;
		if (clientWidth > 0 && clientHeight > 0) {
			renderer.setSize(clientWidth, clientHeight, false);
			fits = fitTurns(stage, clientWidth / clientHeight);
			placed = camera.position.distanceTo(center);
			follow();
			fitChaosScreen(stage, renderer);
		}
	};
	const observer = new ResizeObserver(resize);
	observer.observe(host);
	host.append(renderer.domElement);
	resize();

	const onLost = () => options.onContext?.(false);
	const onRestored = () => options.onContext?.(true);
	renderer.domElement.addEventListener("webglcontextlost", onLost);
	renderer.domElement.addEventListener("webglcontextrestored", onRestored);

	const particles = startParticles(stage, {
		motion: options.motion,
		onError: options.onTextureError,
	});

	const timer = new Timer();
	let visible = true;
	const tick = () => {
		timer.update();
		if (options.motion) {
			mixer?.update(timer.getDelta());
			stage.surface.time.value += timer.getDelta();
			if (stage.chaos) {
				stage.chaos.time.value += timer.getDelta();
			}
			particles.step(timer.getDelta());
		}
		controls.update(timer.getDelta());
		follow();
		renderer.render(scene, camera);
	};
	renderer.setAnimationLoop(tick);

	return {
		dispose: () => {
			renderer.setAnimationLoop(null);
			observer.disconnect();
			controls.dispose();
			particles.dispose();
			disposeStage(stage);
			renderer.dispose();
			// The context given up here is not one the browser took away.
			renderer.domElement.removeEventListener("webglcontextlost", onLost);
			renderer.domElement.removeEventListener(
				"webglcontextrestored",
				onRestored
			);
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
