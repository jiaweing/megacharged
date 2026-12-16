"use client";

import { createContext } from "react";

import type { MountedScene, SceneOptions } from "@/components/game/model-scene";
import {
	canShow3d,
	prefersReducedMotion,
} from "@/components/game/model-support";
import { mountLiveModel } from "@/components/game/mount-model";

/**
 * How a record card turns live: the viewer code (three.js) is fetched only
 * when the first card asks for it, never with the list. The panel shell can
 * pass its own through LiveSceneContext; the tests pass a fake.
 */

export interface LiveScene {
	/** This device may show live 3D (WebGL, memory, data saver). */
	canShow: () => boolean;
	/** Puts the model at `url` into `host`; resolves when it is drawn. */
	mount: (
		host: HTMLElement,
		url: string,
		options: SceneOptions
	) => Promise<MountedScene>;
	/** The reader asked for less motion: no auto turn. */
	reducedMotion: () => boolean;
}

export const BROWSER_LIVE_SCENE: LiveScene = {
	canShow: canShow3d,
	mount: mountLiveModel,
	reducedMotion: prefersReducedMotion,
};

export const LiveSceneContext = createContext<LiveScene>(BROWSER_LIVE_SCENE);
