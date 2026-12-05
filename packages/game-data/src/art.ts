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

export interface StoredArt {
	cover?: StoredArtImage;
	icon?: StoredArtImage;
	map?: StoredMapArt;
}

export const UI_ART_GROUPS = ["glyph", "currency", "world"] as const;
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

export interface EntityArt {
	cover?: ArtImage;
	icon?: ArtImage;
	map?: MapArt;
}

export interface UiArtItem {
	group: UiArtGroup;
	label: string;
	name: string;
	urls: Record<string, string>;
}

export type ArtRole = "cover" | "icon";

export const ICON_URL_SIZE = "256";
export const COVER_URL_SIZE = "640";
const WEBP = ".webp";

/** The content hash part of a stored file name, used as the cache key `v`. */
export const fileVersion = (file: string): string =>
	file.endsWith(WEBP) ? file.slice(0, -WEBP.length) : file;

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

/** API form of the stored art of one record. */
export function entityArt(
	kind: EntityKind,
	slug: string,
	art: StoredArt | undefined
): EntityArt | undefined {
	if (!(art?.icon || art?.cover || art?.map)) {
		return;
	}
	const image = (role: ArtRole, stored: StoredArtImage): ArtImage => ({
		height: stored.height,
		urls: urlsOf(stored, (size, file) =>
			entityArtUrl(role, kind, slug, size, file)
		),
		width: stored.width,
	});
	const { map } = art;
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
	};
}

/** The part of stored art the list shortcuts read (a projection is enough). */
export interface ArtFileSets {
	cover?: { files: Record<string, string> };
	icon?: { files: Record<string, string> };
}

/** The one-URL shortcuts lists and links carry. */
export function artShortcuts(
	kind: EntityKind,
	slug: string,
	art: ArtFileSets | undefined
): { coverUrl?: string; iconUrl?: string } {
	const icon = art?.icon?.files[ICON_URL_SIZE];
	const cover = art?.cover?.files[COVER_URL_SIZE];
	return {
		coverUrl: cover
			? entityArtUrl("cover", kind, slug, COVER_URL_SIZE, cover)
			: undefined,
		iconUrl: icon
			? entityArtUrl("icon", kind, slug, ICON_URL_SIZE, icon)
			: undefined,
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
