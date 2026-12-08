import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { STILL_PIXELS } from "@mocodb/game-data/still-render";
import sharp from "sharp";

import type { ModelManifest } from "../src/models/manifest";
import type { StillRenderer } from "../src/stills/still-page";
import { tempDir } from "./helpers";

/**
 * Data folders with models and a stand-in for the still renderer, for the
 * still step tests (stills.test.ts) and the update job's models and still
 * steps (model-steps.test.ts). The stand-in paints a square in a colour
 * taken from the glb bytes, so the tests need no Chromium.
 */
export const VERSION = "14.4.0";

/** A fake glb: the bytes only feed the stub renderer's colour. */
export const glb = (seed: number): Uint8Array =>
	new Uint8Array([seed, (seed * 7) % 256, (seed * 13) % 256, 1, 2, 3]);

export const modelEntry = (file: string) => ({
	animated: true,
	bytes: 6,
	file,
	from: [],
	graphTextures: 0,
	size: [1, 1, 1] as [number, number, number],
	textures: 0,
	triangles: 1,
});

/** A data folder with art/models.json and its glb files. */
export function dataFolder(models: Record<string, [string, number]>): string {
	const dir = tempDir();
	const files = join(dir, "art", "files");
	mkdirSync(files, { recursive: true });
	const manifest: ModelManifest = {
		characters: {},
		createdAt: "2026-12-07T00:00:00.000Z",
		failures: [],
		gameVersion: VERSION,
		models: {},
		tools: {},
		unresolved: [],
	};
	for (const [name, [file, seed]] of Object.entries(models)) {
		manifest.models[name] = modelEntry(file);
		writeFileSync(join(files, file), glb(seed));
	}
	writeFileSync(join(dir, "art", "models.json"), JSON.stringify(manifest));
	return dir;
}

/** Counts openings and drawings; paints the glb's first bytes as a colour. */
export function stubRenderer() {
	const counts = { drawn: 0, opened: 0 };
	const open = (): Promise<StillRenderer> => {
		counts.opened += 1;
		return Promise.resolve({
			close: () => Promise.resolve(),
			render: async (bytes: Uint8Array) => {
				counts.drawn += 1;
				const side = STILL_PIXELS["2x"];
				const png = await sharp({
					create: {
						background: { alpha: 0, b: 0, g: 0, r: 0 },
						channels: 4,
						height: side,
						width: side,
					},
				})
					.composite([
						{
							input: {
								create: {
									background: {
										alpha: 1,
										b: bytes[2] ?? 0,
										g: bytes[1] ?? 0,
										r: bytes[0] ?? 0,
									},
									channels: 4,
									height: side / 2,
									width: side / 2,
								},
							},
							left: side / 4,
							top: side / 4,
						},
					])
					.png()
					.toBuffer();
				return new Uint8Array(png);
			},
			tool: "stub",
		});
	};
	return { counts, open };
}

export const FILE_A = `${"a".repeat(20)}.glb`;
export const FILE_B = `${"b".repeat(20)}.glb`;
export const FILE_C = `${"c".repeat(20)}.glb`;

/** A drawing with nothing on it, as a rig without a visible mesh draws. */
export const emptyDrawing = async (): Promise<Uint8Array> =>
	new Uint8Array(
		await sharp({
			create: {
				background: { alpha: 0, b: 0, g: 0, r: 0 },
				channels: 4,
				height: STILL_PIXELS["2x"],
				width: STILL_PIXELS["2x"],
			},
		})
			.png()
			.toBuffer()
	);
