"use client";

import { type RefObject, useContext, useEffect, useRef, useState } from "react";

import type { MountedScene } from "@/components/game/model-scene";

import { LiveSceneContext } from "./live-scene";
import { claimLiveSlot, freeLiveSlot } from "./live-slot";

/**
 * The live model of one record card. While `wanted` (hover, keyboard focus
 * or the card in view on a phone) the card claims the app's one live slot,
 * loads the viewer code and its model, and shows it once drawn; the still
 * stays on top until then. When it is no longer wanted, or another card
 * takes the slot, the scene is disposed and its WebGL context freed.
 */

/** "off": the still shows. "loading": still shows, model on its way. "on": the model shows. */
export type LiveState = "off" | "loading" | "on";

export interface LiveModel {
	/** The element the canvas goes into; undefined without a model. */
	hostRef: RefObject<HTMLSpanElement | null>;
	state: LiveState;
}

export function useLiveModel(
	modelUrl: string | undefined,
	wanted: boolean
): LiveModel {
	const live = useContext(LiveSceneContext);
	const hostRef = useRef<HTMLSpanElement | null>(null);
	const [state, setState] = useState<LiveState>("off");

	useEffect(() => {
		const host = hostRef.current;
		if (!(wanted && modelUrl && host && live.canShow())) {
			setState("off");
			return;
		}
		const id = Symbol(modelUrl);
		let scene: MountedScene | undefined;
		let done = false;
		const stop = () => {
			done = true;
			scene?.dispose();
			scene = undefined;
		};
		claimLiveSlot(id, () => {
			stop();
			setState("off");
		});
		setState("loading");
		live
			.mount(host, modelUrl, {
				motion: !live.reducedMotion(),
				onContext: (alive) => {
					if (!done) {
						setState(alive ? "on" : "off");
					}
				},
			})
			.then((mounted) => {
				if (done) {
					mounted.dispose();
					return;
				}
				scene = mounted;
				setState("on");
			})
			.catch(() => {
				if (!done) {
					freeLiveSlot(id);
					setState("off");
				}
			});
		return () => {
			stop();
			freeLiveSlot(id);
		};
	}, [live, modelUrl, wanted]);

	return { hostRef, state };
}
