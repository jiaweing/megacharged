import type { EntitySummary } from "@mocodb/game-data/api";

import type { MountedScene, SceneOptions } from "@/components/game/model-scene";

import type { LiveScene } from "./live-scene";

/**
 * Records and a fake viewer for the record component tests: records shaped
 * like GET /api/entities/boss of the 14.4.0 import, and a LiveScene that
 * records what was mounted and disposed instead of drawing.
 */

export const BOB = {
	iconUrl: "/api/art/icon/boss/bob/256.webp?v=aaaaaaaaaaaaaaaaaaaa",
	key: "Bob",
	kind: "boss",
	modelUrl: "/api/art/model/boss/bob.glb?v=bbbbbbbbbbbbbbbbbbbb",
	name: "Bob",
	slug: "bob",
	stats: [{ label: "Health", source: "characters.Hitpoints", value: 12_000 }],
	still: {
		blur: "data:image/webp;base64,UklGRgAAAAA=",
		color: "#b6385b",
		height: 256,
		urls: {
			"1x": "/api/art/still/boss/bob/1x.webp?v=cccccccccccccccccccc",
			"2x": "/api/art/still/boss/bob/2x.webp?v=dddddddddddddddddddd",
		},
		width: 256,
	},
} as EntitySummary;

export const OVERLORD = {
	...BOB,
	key: "Overlord",
	modelUrl: "/api/art/model/boss/overlord.glb?v=eeeeeeeeeeeeeeeeeeee",
	name: "Overlord",
	slug: "overlord",
} as EntitySummary;

/** A boss with only its 2D icon (no model in the game files). */
export const ICON_ONLY = {
	iconUrl: "/api/art/icon/boss/alarm-bell/256.webp?v=ffffffffffffffffffff",
	key: "AlarmBell",
	kind: "boss",
	name: "Alarm Bell",
	slug: "alarm-bell",
	stats: [],
} as EntitySummary;

export const BARE = {
	key: "Bare",
	kind: "boss",
	name: "Bare",
	slug: "bare",
	stats: [],
} as EntitySummary;

export interface FakeViewer {
	disposed: string[];
	live: LiveScene;
	mounted: { options: SceneOptions; url: string }[];
	reduced: boolean;
}

export function fakeViewer(): FakeViewer {
	const viewer: FakeViewer = {
		disposed: [],
		live: {
			canShow: () => true,
			mount: (host, url, options): Promise<MountedScene> => {
				viewer.mounted.push({ options, url });
				const canvas = host.ownerDocument.createElement("canvas");
				host.append(canvas);
				return Promise.resolve({
					dispose: () => {
						viewer.disposed.push(url);
						canvas.remove();
					},
					setVisible: () => undefined,
				});
			},
			reducedMotion: () => viewer.reduced,
		},
		mounted: [],
		reduced: false,
	};
	return viewer;
}
