import type { Document } from "@gltf-transform/core";
import {
	EFFECTS_VERSION,
	type EffectSheet,
	type Emitter,
	emitterProblem,
	type ModelPictures,
	type NodeEffect,
	readPictures,
} from "@mocodb/game-data/model-effects";
import sharp from "sharp";

import { WEBP_OPTIONS } from "../art/encode";
import { emptyImage, type RgbaImage } from "../art/image";

/**
 * Stores a model's particle effects with it, in the form of
 * @mocodb/game-data/model-effects: the pictures in the scene's extras, and
 * per effect an empty node under the bone it follows. A model without
 * effects is not touched.
 */

/** One effect of a prefab: its emitters and the bone they follow. */
export interface ModelEffect {
	bone: string;
	emitters: Emitter[];
	/** For the notes on what is left out. */
	name: string;
}

export interface ModelEffects {
	effects: ModelEffect[];
	/** The pictures the emitters name by index (packSheet). */
	sheets: EffectSheet[];
}

/** Longest side of one frame in the web model. */
export const FRAME_SIZE = 128;

/**
 * Hangs each effect on its bone and returns notes on what was left out: an
 * effect whose bone the rig does not have, or has twice, and an emitter with
 * a missing or wrong value.
 */
export function addEffects(doc: Document, input: ModelEffects): string[] {
	const gameEffects: ModelPictures = {
		sheets: input.sheets,
		version: EFFECTS_VERSION,
	};
	if (!readPictures(gameEffects)) {
		return ["effects: the pictures do not read"];
	}
	const notes: string[] = [];
	const root = doc.getRoot();
	const nodes = root.listNodes();
	let added = 0;
	for (const { bone, emitters, name } of input.effects) {
		const [node, second] = nodes.filter((each) => each.getName() === bone);
		if (!node || second) {
			notes.push(
				`effect ${name}: ${node ? "more than one" : "no"} bone ${bone}`
			);
			continue;
		}
		const whole = emitters.filter((emitter, index) => {
			const problem = emitterProblem(emitter, input.sheets);
			if (problem) {
				notes.push(`effect ${name}: emitter ${index} has no usable ${problem}`);
			}
			return !problem;
		});
		if (whole.length > 0) {
			const gameEffect: NodeEffect = { emitters: whole };
			node.addChild(doc.createNode(`effect ${name}`).setExtras({ gameEffect }));
			added += 1;
		}
	}
	const scene = root.getDefaultScene() ?? root.listScenes()[0];
	if (added > 0 && scene) {
		scene.setExtras({ ...scene.getExtras(), gameEffects });
	}
	return notes;
}

/**
 * Packs the frames of one animation into a sheet. All frames must be drawn
 * on the same box, so a particle does not jump between them.
 */
export async function packSheet(
	frames: readonly RgbaImage[]
): Promise<EffectSheet> {
	const [first] = frames;
	if (!first) {
		throw new Error("an effect picture has no frames");
	}
	if (
		frames.some(
			(frame) => frame.width !== first.width || frame.height !== first.height
		)
	) {
		throw new Error("the frames of an effect picture differ in size");
	}
	const scale = Math.min(1, FRAME_SIZE / Math.max(first.width, first.height));
	const width = Math.max(1, Math.round(first.width * scale));
	const height = Math.max(1, Math.round(first.height * scale));
	const columns = Math.ceil(Math.sqrt(frames.length));
	const sheet = emptyImage(
		columns * width,
		Math.ceil(frames.length / columns) * height
	);
	const small = await Promise.all(
		frames.map((frame) =>
			sharp(frame.data, {
				raw: { channels: 4, height: frame.height, width: frame.width },
			})
				.resize(width, height, { fit: "fill" })
				.raw()
				.toBuffer()
		)
	);
	for (const [index, pixels] of small.entries()) {
		const left = (index % columns) * width;
		const top = Math.floor(index / columns) * height;
		for (let y = 0; y < height; y += 1) {
			sheet.data.set(
				pixels.subarray(y * width * 4, (y + 1) * width * 4),
				((top + y) * sheet.width + left) * 4
			);
		}
	}
	const webp = await sharp(sheet.data, {
		raw: { channels: 4, height: sheet.height, width: sheet.width },
	})
		.webp(WEBP_OPTIONS)
		.toBuffer();
	return {
		columns,
		frames: frames.length,
		height,
		webp: webp.toString("base64"),
		width,
	};
}
