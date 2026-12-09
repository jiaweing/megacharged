import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { ApkSource } from "../apk-source";
import type { ExtractedData } from "../import/load";
import { parseMapBin } from "../map-bin";
import { ART_DIR, ART_FILES_DIR } from "./art-files";
import { astcencVersion } from "./astc";
import { writeChaosIcons } from "./chaos-icons";
import {
	type ArtVariants,
	COVER_SIZES,
	ICON_SIZES,
	imageTools,
	thumbnail,
	UI_SIZES,
	writeSingle,
	writeSquareVariants,
	writeWideVariants,
} from "./encode";
import type { RgbaImage } from "./image";
import {
	MAP_PIXELS_PER_TILE,
	type MapPalette,
	paletteFrom,
	renderMapBase,
} from "./map-base";
import { SpriteSheet } from "./sheet";
import {
	type SpriteRole,
	spriteKey,
	type WantedMap,
	type WantedSprite,
	wantedArt,
} from "./wanted";

const SC_DIR = "sc/";
const SCENE_DIR = "server_scene/";
const MAP_EXT = ".map_bin";
const PALETTE_SAMPLE_WIDTH = 96;

export interface SpriteArt extends ArtVariants {
	id: string;
	role: SpriteRole;
}

export interface MapArtEntry extends ArtVariants {
	map: string;
	palette: MapPalette;
	pixelsPerTile: number;
}

/** art/manifest.json: everything the import needs to link art to records. */
export interface ArtManifest {
	createdAt: string;
	failures: { error: string; item: string }[];
	gameVersion: string;
	maps: Record<string, MapArtEntry>;
	/** By spriteKey(role, id). */
	sprites: Record<string, SpriteArt>;
	/** Sprites that exist but draw nothing (for example text-only exports). */
	spritesWithoutPixels: string[];
	tools: Record<string, string>;
}

const VARIANTS: Record<
	SpriteRole,
	(dir: string, image: RgbaImage) => Promise<ArtVariants | undefined>
> = {
	cover: (dir, image) => writeWideVariants(dir, image, COVER_SIZES),
	icon: (dir, image) => writeSquareVariants(dir, image, ICON_SIZES),
	ui: (dir, image) => writeSquareVariants(dir, image, UI_SIZES),
};

/** Opens each .sc file once; missing files map to undefined. */
function sheetOpener(source: ApkSource, astcenc: string) {
	const sheets = new Map<string, SpriteSheet | null>();
	return (file: string): SpriteSheet | undefined => {
		if (!sheets.has(file)) {
			sheets.set(
				file,
				source.hasAsset(`${SC_DIR}${file}`)
					? new SpriteSheet(
							file,
							(name) => source.readAsset(`${SC_DIR}${name}`),
							astcenc
						)
					: null
			);
		}
		return sheets.get(file) ?? undefined;
	};
}

const failure = (item: string, error: unknown) => ({
	error: (error as Error).message,
	item,
});

/**
 * Renders every wanted sprite, one .sc file after the other so only one
 * file's textures are held at a time. Returns small copies of the covers.
 */
async function writeSprites(
	manifest: ArtManifest,
	sprites: WantedSprite[],
	sheet: (file: string) => SpriteSheet | undefined,
	filesDir: string
): Promise<Map<string, RgbaImage>> {
	const coverSamples = new Map<string, RgbaImage>();
	let currentFile = "";
	for (const { id, role } of sprites) {
		const [file = "", name = ""] = id.split("#");
		if (file !== currentFile) {
			sheet(currentFile)?.release();
			currentFile = file;
		}
		try {
			const owner = sheet(file);
			if (!owner?.has(name)) {
				throw new Error("export is not in the APK");
			}
			const image = owner.render(name);
			const variants = image
				? // biome-ignore lint/performance/noAwaitInLoops: one sprite at a time bounds memory (decoded textures are large)
					await VARIANTS[role](filesDir, image)
				: undefined;
			if (!(image && variants)) {
				manifest.spritesWithoutPixels.push(id);
				continue;
			}
			manifest.sprites[spriteKey(role, id)] = { ...variants, id, role };
			if (role === "cover") {
				coverSamples.set(id, await thumbnail(image, PALETTE_SAMPLE_WIDTH));
			}
		} catch (error) {
			manifest.failures.push(failure(id, error));
		}
	}
	sheet(currentFile)?.release();
	return coverSamples;
}

/** Draws the top-down base of every wanted map from its tile grid. */
async function writeMaps(
	manifest: ArtManifest,
	source: ApkSource,
	maps: WantedMap[],
	coverSamples: Map<string, RgbaImage>,
	filesDir: string
): Promise<void> {
	const scenePaths = new Map(
		source
			.assetPaths()
			.filter((path) => path.startsWith(SCENE_DIR) && path.endsWith(MAP_EXT))
			.map((path) => [
				path.slice(SCENE_DIR.length, -MAP_EXT.length).toLowerCase(),
				path,
			])
	);
	for (const { cover, map } of maps) {
		try {
			const path = scenePaths.get(map);
			if (!path) {
				throw new Error("map file is not in the APK");
			}
			const palette = paletteFrom(cover ? coverSamples.get(cover) : undefined);
			const base = renderMapBase(parseMapBin(source.readAsset(path)), palette);
			manifest.maps[map] = {
				// biome-ignore lint/performance/noAwaitInLoops: one map at a time bounds memory
				...(await writeSingle(filesDir, base)),
				map,
				palette,
				pixelsPerTile: MAP_PIXELS_PER_TILE,
			};
		} catch (error) {
			manifest.failures.push(failure(`map ${map}`, error));
		}
	}
}

/**
 * Draws the game art of one release into `<data>/art`: decoded and cut
 * sprites as WebP in web sizes, and the top-down map bases.
 */
export async function extractArt(
	source: ApkSource,
	data: ExtractedData,
	astcenc: string,
	log: (line: string) => void
): Promise<ArtManifest> {
	const out = join(data.dir, ART_DIR);
	const filesDir = join(out, ART_FILES_DIR);
	mkdirSync(filesDir, { recursive: true });
	const manifest: ArtManifest = {
		createdAt: new Date().toISOString(),
		failures: [],
		gameVersion: data.manifest.gameVersion,
		maps: {},
		sprites: {},
		spritesWithoutPixels: [],
		tools: { astcenc: astcencVersion(astcenc), ...imageTools() },
	};
	const sheet = sheetOpener(source, astcenc);
	const wanted = wantedArt(data, (file) => sheet(file)?.exportNames() ?? []);
	log(`${wanted.sprites.length} sprites and ${wanted.maps.length} maps wanted`);
	const coverSamples = await writeSprites(
		manifest,
		wanted.sprites,
		sheet,
		filesDir
	);
	log(`${Object.keys(manifest.sprites).length} sprites written`);
	const chaos = await writeChaosIcons(data, manifest, filesDir);
	log(`${chaos} chaos monster icons drawn`);
	await writeMaps(manifest, source, wanted.maps, coverSamples, filesDir);
	log(`${Object.keys(manifest.maps).length} map bases written`);
	writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 1));
	return manifest;
}
