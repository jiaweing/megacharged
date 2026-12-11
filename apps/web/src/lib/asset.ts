import type { StillArt } from "@mocodb/game-data/art";
import { ENV } from "@/env";

const TRAILING_SLASH = /\/$/;

/** The environment value, or nothing where the environment is not loaded. */
const fromEnv = (): string | undefined => {
	try {
		return ENV.NEXT_PUBLIC_SERVER_URL as string | undefined;
	} catch {
		// No environment here, such as a browser bundle without it.
	}
};

/**
 * The address of the game API, without a trailing slash. Works in server and
 * client components. On the server it is the environment value. A production
 * browser bundle does not carry that value, so the root layout writes it on
 * the page as `<html data-api>` and the browser reads it from there. Never
 * throws: with no address at all, paths stay relative.
 */
export const apiBase = (): string => {
	const onPage =
		typeof document === "undefined"
			? undefined
			: document.documentElement.dataset.api;
	return (onPage || fromEnv() || "").replace(TRAILING_SLASH, "");
};

/**
 * Absolute URL of an image path the game API hands out, such as an icon or a
 * map. Works in server and client components.
 */
export const assetUrl = (path: string): string => `${apiBase()}${path}`;

/** One picture of the art API in its sizes, by size label. */
export interface ArtImage {
	height: number;
	urls: Record<string, string>;
	width: number;
}

/** The top-down base of an area, drawn from the game's tile grid. */
export interface MapArt {
	height: number;
	pixelsPerTile: number;
	url: string;
	width: number;
}

/** The 3D model of a monster or boss: a glb the model viewer loads. */
export interface ModelArt {
	animated: boolean;
	bytes: number;
	url: string;
}

export interface EntityArt {
	cover?: ArtImage;
	icon?: ArtImage;
	map?: MapArt;
	model?: ModelArt;
	/** Still of the 3D model: the poster until the model loads. */
	still?: StillArt;
}

/** The art block of an entity detail; empty until the API has art for it. */
export const artOf = (entity: object | undefined): EntityArt =>
	(entity as { art?: EntityArt } | undefined)?.art ?? {};

/**
 * Largest model file, in bytes, that holds nothing to draw. Some game objects,
 * such as the portals, convert to a model with no shapes in it: about a
 * hundred bytes. A model with anything in it is many kilobytes.
 */
export const EMPTY_MODEL_BYTES = 1024;

/**
 * The 3D model of a record worth showing, as the path the API sent, or
 * nothing. An empty model is no model: a dark box with nothing in it. A
 * record detail tells the size of its model; a list item does not, so there
 * the still decides, as the game API only draws a still of a model with
 * something in it.
 */
export const modelUrlOf = (record: object | undefined): string | undefined => {
	const item = record as
		| { modelUrl?: unknown; still?: unknown; art?: EntityArt }
		| undefined;
	const model = item?.art?.model;
	const url =
		typeof item?.modelUrl === "string" && item.modelUrl
			? item.modelUrl
			: model?.url;
	if (!url) {
		return;
	}
	if (typeof model?.bytes === "number") {
		return model.bytes > EMPTY_MODEL_BYTES ? url : undefined;
	}
	return item?.still || item?.art?.still ? url : undefined;
};

const sized = (
	record: object | undefined,
	field: "coverUrl" | "iconUrl",
	from: string,
	to: string
): string | undefined => {
	const path = (record as Record<string, unknown> | undefined)?.[field];
	if (typeof path !== "string" || !path) {
		return;
	}
	return assetUrl(from === to ? path : path.replace(from, to));
};

/**
 * The game icon of a list item or reference, when the API sent one. The API
 * hands out the 256 pixel file; 96 is enough for pins and list rows.
 */
export const iconUrlOf = (
	record: object | undefined,
	size: 96 | 256 = 256
): string | undefined => sized(record, "iconUrl", "/256.webp", `/${size}.webp`);

/** The scenic picture of an area, rift or world, when the API sent one. */
export const coverUrlOf = (
	record: object | undefined,
	size: 640 | 1280 = 640
): string | undefined =>
	sized(record, "coverUrl", "/640.webp", `/${size}.webp`);

/** One size of an art picture as an absolute URL. */
export const artUrl = (
	image: ArtImage | undefined,
	size: string
): string | undefined => {
	const path = image?.urls[size] ?? Object.values(image?.urls ?? {}).at(-1);
	return path ? assetUrl(path) : undefined;
};

/** Narrowest picture, in pixels, that still looks sharp across a page band. */
const BAND_MIN_WIDTH = 900;

/**
 * The scenic picture of a record for the band at the top of its page. Small
 * pictures, like the world art, are left out: stretched that far they blur.
 */
export const bandCoverOf = (entity: object | undefined): string | undefined => {
	const { cover } = artOf(entity);
	return cover && cover.width >= BAND_MIN_WIDTH
		? artUrl(cover, "1280")
		: undefined;
};

/**
 * The size of a record's scenic picture when it is big enough to open full
 * screen. Small pictures, like the world art, would only blur.
 */
export const viewerSizeOf = (
	entity: object | undefined
): { height: number; width: number } | undefined => {
	const { cover } = artOf(entity);
	return cover && cover.width >= BAND_MIN_WIDTH
		? { height: cover.height, width: cover.width }
		: undefined;
};
