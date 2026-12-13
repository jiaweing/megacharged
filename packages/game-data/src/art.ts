import type { EntityKind } from "./kinds";

/**
 * Game art as stored with the records and as the API hands it out. Stored
 * art names files (content hashes); the API turns them into URLs that go
 * through the release gate (see apps/server routes/art.ts).
 */

/** One picture in several sizes: size label ("96", "640", "full") to file name. */
export interface StoredArtImage {
	files: Record<string, string>;
	height: number;
	width: number;
}

export interface MapPalette {
	edge: string;
	ground: string;
	passage: string;
	shade: string;
}

/** Top-down map base drawn from the tile grid; pixel = tile * pixelsPerTile. */
export interface StoredMapArt extends StoredArtImage {
	palette: MapPalette;
	pixelsPerTile: number;
}

/** 3D model of a monster or boss: one glb (meshopt compressed, WebP textures). */
export interface StoredModel {
	/** Has an idle animation. */
	animated: boolean;
	bytes: number;
	/** Content hash plus ".glb". */
	file: string;
}

/** Sizes of a model still: 1x for list rows and cards, 2x for sharp screens. */
export const STILL_SIZES = ["1x", "2x"] as const;
export type StillSize = (typeof STILL_SIZES)[number];

/** What a still adds to a picture: the colour and blur shown while it loads. */
export interface StillLook {
	/** A tiny blurred copy of the still as a WebP data URL (a few hundred bytes). */
	blur: string;
	/** Main colour of the model, "#rrggbb", alpha weighted. */
	color: string;
}

/**
 * Still of a 3D model, drawn at build time by the still step with the camera
 * and lights of the model viewer (tools/extract/src/stills). Square, on a
 * transparent background; `files` holds the STILL_SIZES, width and height
 * are those of the 1x file.
 */
export type StoredStill = StoredArtImage & StillLook;

export interface StoredArt {
	cover?: StoredArtImage;
	icon?: StoredArtImage;
	map?: StoredMapArt;
	model?: StoredModel;
	still?: StoredStill;
}

export const UI_ART_GROUPS = ["glyph", "currency", "world", "item"] as const;
export type UiArtGroup = (typeof UI_ART_GROUPS)[number];

/** API form of a picture: size label to URL. */
export interface ArtImage {
	height: number;
	urls: Record<string, string>;
	width: number;
}

export interface MapArt {
	height: number;
	palette: MapPalette;
	pixelsPerTile: number;
	url: string;
	width: number;
}

/** API form of a 3D model. */
export interface ModelArt {
	animated: boolean;
	bytes: number;
	url: string;
}

/** API form of a model still: the 1x and 2x URLs plus colour and blur. */
export interface StillArt extends StillLook {
	height: number;
	urls: Record<StillSize, string>;
	width: number;
}

export interface EntityArt {
	cover?: ArtImage;
	icon?: ArtImage;
	map?: MapArt;
	model?: ModelArt;
	still?: StillArt;
}

export interface UiArtItem {
	group: UiArtGroup;
	label: string;
	name: string;
	urls: Record<string, string>;
}

export type ArtRole = "cover" | "icon" | "still";

export const ICON_URL_SIZE = "256";
export const COVER_URL_SIZE = "640";
const WEBP = ".webp";

export const GLB = ".glb";

/** The content hash part of a stored file name, used as the cache key `v`. */
export const fileVersion = (file: string): string => {
	for (const extension of [WEBP, GLB]) {
		if (file.endsWith(extension)) {
			return file.slice(0, -extension.length);
		}
	}
	return file;
};

export const modelArtUrl = (
	kind: EntityKind,
	slug: string,
	file: string
): string =>
	`/api/art/model/${kind}/${encodeURIComponent(slug)}${GLB}?v=${fileVersion(file)}`;

export const entityArtUrl = (
	role: ArtRole,
	kind: EntityKind,
	slug: string,
	size: string,
	file: string
): string =>
	`/api/art/${role}/${kind}/${encodeURIComponent(slug)}/${size}${WEBP}?v=${fileVersion(file)}`;

export const mapArtUrl = (
	kind: EntityKind,
	slug: string,
	file: string
): string =>
	`/api/art/map/${kind}/${encodeURIComponent(slug)}${WEBP}?v=${fileVersion(file)}`;

export const uiArtUrl = (name: string, size: string, file: string): string =>
	`/api/art/ui/${encodeURIComponent(name)}/${size}${WEBP}?v=${fileVersion(file)}`;

const urlsOf = (
	image: StoredArtImage,
	url: (size: string, file: string) => string
): Record<string, string> =>
	Object.fromEntries(
		Object.entries(image.files).map(([size, file]) => [size, url(size, file)])
	);

/** API form of a stored still; undefined when a size is missing. */
export function stillArt(
	kind: EntityKind,
	slug: string,
	still: StoredStill | undefined
): StillArt | undefined {
	const one = still?.files["1x"];
	const two = still?.files["2x"];
	if (!(still && one && two)) {
		return;
	}
	return {
		blur: still.blur,
		color: still.color,
		height: still.height,
		urls: {
			"1x": entityArtUrl("still", kind, slug, "1x", one),
			"2x": entityArtUrl("still", kind, slug, "2x", two),
		},
		width: still.width,
	};
}

/** API form of the stored art of one record. */
export function entityArt(
	kind: EntityKind,
	slug: string,
	art: StoredArt | undefined
): EntityArt | undefined {
	if (!(art?.icon || art?.cover || art?.map || art?.model || art?.still)) {
		return;
	}
	const image = (role: ArtRole, stored: StoredArtImage): ArtImage => ({
		height: stored.height,
		urls: urlsOf(stored, (size, file) =>
			entityArtUrl(role, kind, slug, size, file)
		),
		width: stored.width,
	});
	const { map, model } = art;
	return {
		cover: art.cover ? image("cover", art.cover) : undefined,
		icon: art.icon ? image("icon", art.icon) : undefined,
		map: map?.files.full
			? {
					height: map.height,
					palette: map.palette,
					pixelsPerTile: map.pixelsPerTile,
					url: mapArtUrl(kind, slug, map.files.full),
					width: map.width,
				}
			: undefined,
		model: model?.file
			? {
					animated: model.animated,
					bytes: model.bytes,
					url: modelArtUrl(kind, slug, model.file),
				}
			: undefined,
		still: stillArt(kind, slug, art.still),
	};
}

/** The part of stored art the list shortcuts read (a projection is enough). */
export interface ArtFileSets {
	cover?: { files: Record<string, string> };
	icon?: { files: Record<string, string> };
	model?: { file: string };
	still?: StoredStill;
}

/** The art shortcuts lists and links carry (ArtShortcuts in api.ts). */
export interface ArtShortcutUrls {
	/** Wide scenic art, 640 px (areas, rifts, worlds). */
	coverUrl?: string;
	/** Square icon, 256 px, or the largest size the record has under that. */
	iconUrl?: string;
	/** The 3D model (glb) a list card turns live on hover or focus. */
	modelUrl?: string;
	/** Still of the 3D model with its loading colour and blur. */
	still?: StillArt;
}

/** A size key of a stored picture, in pixels ("64", "256"). */
const PIXEL_SIZE = /^\d+$/;

/**
 * The icon file a shortcut links: the 256 px one, else the largest size
 * stored. Art drawn smaller than 256 px is never scaled up on import, so the
 * portal glyph of the invasion portals has only 64 and 128; without this the
 * Kitty Portal and the other portals had no picture on their record.
 */
const iconFile = (
	files: Record<string, string> | undefined
): { file: string; size: string } | undefined => {
	const exact = files?.[ICON_URL_SIZE];
	if (exact) {
		return { file: exact, size: ICON_URL_SIZE };
	}
	const [size] = Object.keys(files ?? {})
		.filter((key) => PIXEL_SIZE.test(key))
		.sort((a, b) => Number(b) - Number(a));
	const file = size ? files?.[size] : undefined;
	return size && file ? { file, size } : undefined;
};

/** The art shortcuts lists and links carry. */
export function artShortcuts(
	kind: EntityKind,
	slug: string,
	art: ArtFileSets | undefined
): ArtShortcutUrls {
	const icon = iconFile(art?.icon?.files);
	const cover = art?.cover?.files[COVER_URL_SIZE];
	const model = art?.model?.file;
	return {
		coverUrl: cover
			? entityArtUrl("cover", kind, slug, COVER_URL_SIZE, cover)
			: undefined,
		iconUrl: icon
			? entityArtUrl("icon", kind, slug, icon.size, icon.file)
			: undefined,
		modelUrl: model ? modelArtUrl(kind, slug, model) : undefined,
		still: stillArt(kind, slug, art?.still),
	};
}

export const uiArtItem = (
	name: string,
	group: UiArtGroup,
	label: string,
	art: StoredArtImage
): UiArtItem => ({
	group,
	label,
	name,
	urls: urlsOf(art, (size, file) => uiArtUrl(name, size, file)),
});
