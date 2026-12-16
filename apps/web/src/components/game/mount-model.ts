import { reportModelTrouble } from "@/lib/model-report";

import type { MountedScene, SceneOptions } from "./model-scene";

/**
 * Puts a live model into an element, for the record's hero (model-viewer.tsx)
 * and the record cards: fetches the viewer code (three.js) only now, and
 * reports what goes wrong. A failure still rejects, so the caller keeps its
 * picture.
 */
export async function mountLiveModel(
	host: HTMLElement,
	url: string,
	options: Pick<SceneOptions, "motion" | "onContext">
): Promise<MountedScene> {
	try {
		const { mountModel } = await import("./model-scene");
		return await mountModel(host, url, {
			...options,
			onContext: (alive) => {
				if (!alive) {
					reportModelTrouble("webgl", url);
				}
				options.onContext?.(alive);
			},
			onTextureError: () => reportModelTrouble("texture", url),
		});
	} catch (error) {
		reportModelTrouble("model", url, error);
		throw error;
	}
}
