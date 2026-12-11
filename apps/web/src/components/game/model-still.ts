import {
	RENDER_STILL_GLOBAL,
	type RenderStill,
} from "@mocodb/game-data/still-render";

import {
	createRenderer,
	disposeStage,
	loadModel,
	stageModel,
} from "./model-stage";

/**
 * Draws one still of a creature model. Not part of the site: the still step
 * (tools/extract/src/stills) bundles this file and runs it in a headless
 * browser, which calls RENDER_STILL_GLOBAL once per model. The camera, lights
 * and pose come from model-stage.ts, the rule of the live viewer.
 */

const bytesOf = (base64: string): ArrayBuffer => {
	const text = atob(base64);
	const bytes = new Uint8Array(text.length);
	for (let index = 0; index < text.length; index += 1) {
		bytes[index] = text.charCodeAt(index);
	}
	return bytes.buffer;
};

/** A square PNG data URL of the model at rest, transparent around it. */
const renderStill: RenderStill = async (glbBase64, size) => {
	const renderer = createRenderer({ keepFrame: true });
	try {
		renderer.setPixelRatio(1);
		renderer.setSize(size, size, false);
		const stage = await stageModel(
			renderer,
			await loadModel(bytesOf(glbBase64))
		);
		stage.camera.aspect = 1;
		stage.camera.updateProjectionMatrix();
		renderer.render(stage.scene, stage.camera);
		const url = renderer.domElement.toDataURL("image/png");
		disposeStage(stage);
		return url;
	} finally {
		renderer.dispose();
		renderer.forceContextLoss();
	}
};

(globalThis as Record<string, unknown>)[RENDER_STILL_GLOBAL] = renderStill;
