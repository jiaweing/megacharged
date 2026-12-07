import type { StillSize } from "./art";

/**
 * The contract between the still step (tools/extract/src/stills, in Bun) and
 * the page it drives in a headless browser (apps/web components/game/
 * model-still.ts, bundled with three.js). Kept here so neither side imports
 * the other.
 */

/** Global function the page defines and the still step calls per model. */
export const RENDER_STILL_GLOBAL = "mocodbRenderStill";

/** Draws a glb (base64) as a square PNG data URL `size` pixels wide. */
export type RenderStill = (glbBase64: string, size: number) => Promise<string>;

/** Pixel width (and height) of each still size; 2x is drawn, 1x scaled down. */
export const STILL_PIXELS: Record<StillSize, number> = { "1x": 256, "2x": 512 };
