/**
 * Whether this device should show a live 3D model, shared by the page
 * viewer (model-viewer.tsx) and the record cards (components/records). The
 * picture or still stays when 3D is not a good idea: no WebGL, a phone with
 * little memory, or data saver on.
 */

/** navigator.deviceMemory in GB; below this the picture stays. */
const MIN_DEVICE_MEMORY = 2;

let webgl: boolean | undefined;

const hasWebgl = (): boolean => {
	if (webgl === undefined) {
		try {
			const canvas = document.createElement("canvas");
			webgl = Boolean(
				canvas.getContext("webgl2") ?? canvas.getContext("webgl")
			);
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
