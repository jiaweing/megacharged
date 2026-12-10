/**
 * Whether this device should show a live 3D model, shared by the page
 * viewer (model-viewer.tsx) and the record cards (components/records). The
 * picture or still stays when 3D is not a good idea: no WebGL, WebGL drawn
 * by the processor instead of a graphics chip, a phone with little memory,
 * or data saver on.
 */

/** navigator.deviceMemory in GB; below this the picture stays. */
const MIN_DEVICE_MEMORY = 2;

/**
 * Renderer names of WebGL drawn by the processor. The viewer redraws every
 * frame while it turns, and on these each frame is a long task that freezes
 * the page: on 11 Dec 2026 a boss page held the main thread for 119 s of a
 * Lighthouse phone run.
 */
const SOFTWARE_RENDERER =
	/swiftshader|llvmpipe|softpipe|software|basic render/i;

type ProbeContext = Pick<
	WebGLRenderingContext,
	"getExtension" | "getParameter"
>;

/**
 * Whether a WebGL context draws on a graphics chip. A missing context means
 * no (the browser refused it under failIfMajorPerformanceCaveat); a browser
 * that hides the renderer name gets the benefit of the doubt.
 */
export function drawsOnGpu(gl: ProbeContext | null): boolean {
	if (!gl) {
		return false;
	}
	const info = gl.getExtension("WEBGL_debug_renderer_info");
	if (!info) {
		return true;
	}
	const name = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? "");
	return !SOFTWARE_RENDERER.test(name);
}

let webgl: boolean | undefined;

const hasWebgl = (): boolean => {
	if (webgl === undefined) {
		try {
			const canvas = document.createElement("canvas");
			const attributes: WebGLContextAttributes = {
				failIfMajorPerformanceCaveat: true,
			};
			const gl = (canvas.getContext("webgl2", attributes) ??
				canvas.getContext("webgl", attributes)) as WebGLRenderingContext | null;
			webgl = drawsOnGpu(gl);
			// The probe's context is not needed again; browsers cap live ones.
			gl?.getExtension("WEBGL_lose_context")?.loseContext();
		} catch {
			webgl = false;
		}
	}
	return webgl;
};

export function canShow3d(): boolean {
	if (typeof navigator === "undefined") {
		return false;
	}
	const nav = navigator as Navigator & {
		connection?: { saveData?: boolean };
		deviceMemory?: number;
	};
	if (nav.connection?.saveData) {
		return false;
	}
	if (nav.deviceMemory !== undefined && nav.deviceMemory < MIN_DEVICE_MEMORY) {
		return false;
	}
	return hasWebgl();
}

/** The reader asked for less motion: no auto turn, no idle clip. */
export const prefersReducedMotion = (): boolean =>
	typeof window !== "undefined" &&
	window.matchMedia("(prefers-reduced-motion: reduce)").matches;
