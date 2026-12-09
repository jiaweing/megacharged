import { join } from "node:path";

import sharp from "sharp";

import {
	CHAOS_BADGE,
	chaosIconBase,
	chaosIconIds,
} from "../import/chaos";
import type { ExtractedData } from "../import/load";
import {
	ICON_SIZES,
	storeArtFile,
	WEBP_OPTIONS,
	writeSquareVariants,
} from "./encode";
import type { ArtManifest, SpriteArt } from "./extract-art";
import { spriteKey } from "./wanted";

/**
 * Draws the chaos monster icons (import/chaos.ts) from art the art step has
 * already written: the base monster's icon with the game's chaos monster map
 * sign in its lower right corner, and the sign alone as an icon for chaos
 * monsters whose base has no icon. Needs no APK, so it can also run on a
 * data folder drawn before chaos icons existed (chaos-icons.ts).
 */

/** Side of the sign, as a share of the icon's side. */
const BADGE_SHARE = 0.46;
/** The sign is drawn from its largest UI file. */
const BADGE_SIZE = "128";

const fileOf = (filesDir: string, sprite: SpriteArt, size: string): string => {
	const name = sprite.files[size];
	if (!name) {
		throw new Error(`${sprite.id} has no ${size} file`);
	}
	return join(filesDir, name);
};

async function writeBadged(
	filesDir: string,
	base: SpriteArt,
	badgeFile: string
): Promise<Record<string, string>> {
	const entries = await Promise.all(
		ICON_SIZES.map(async (size) => {
			const side = Math.round(size * BADGE_SHARE);
			const badge = await sharp(badgeFile)
				.resize(side, side, { fit: "contain", kernel: "lanczos3" })
				.png()
				.toBuffer();
			const bytes = await sharp(fileOf(filesDir, base, String(size)))
				.resize(size, size)
				.composite([{ input: badge, left: size - side, top: size - side }])
				.webp(WEBP_OPTIONS)
				.toBuffer();
			return [String(size), storeArtFile(filesDir, bytes)] as const;
		})
	);
	return Object.fromEntries(entries);
}

async function writeBadgeAlone(
	filesDir: string,
	badgeFile: string
): Promise<SpriteArt | undefined> {
	const { data, info } = await sharp(badgeFile)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const variants = await writeSquareVariants(
		filesDir,
		{ data: new Uint8Array(data), height: info.height, width: info.width },
		ICON_SIZES
	);
	return variants && { ...variants, id: CHAOS_BADGE, role: "icon" };
}

/**
 * Adds every chaos icon the data needs to the manifest (sprites by
 * spriteKey("icon", chaosIconId(...))); returns how many were drawn. One
 * that cannot be drawn is a manifest failure, like any other sprite.
 */
export async function writeChaosIcons(
	data: ExtractedData,
	manifest: ArtManifest,
	filesDir: string
): Promise<number> {
	const badge = manifest.sprites[spriteKey("ui", CHAOS_BADGE)];
	const ids = chaosIconIds(data);
	if (!badge) {
		if (ids.length > 0) {
			manifest.failures.push({
				error: "the chaos sign was not drawn",
				item: "chaos icons",
			});
		}
		return 0;
	}
	const badgeFile = fileOf(filesDir, badge, BADGE_SIZE);
	let written = 0;
	for (const id of ids) {
		try {
			const baseId = chaosIconBase(id);
			const base = baseId
				? manifest.sprites[spriteKey("icon", baseId)]
				: undefined;
			if (baseId && !base) {
				throw new Error(`its base icon ${baseId} was not drawn`);
			}
			const sprite: SpriteArt | undefined = base
				? {
						// biome-ignore lint/performance/noAwaitInLoops: a few dozen small icons, one at a time
						files: await writeBadged(filesDir, base, badgeFile),
						height: base.height,
						id,
						role: "icon",
						width: base.width,
					}
				: await writeBadgeAlone(filesDir, badgeFile);
			if (sprite) {
				manifest.sprites[spriteKey("icon", id)] = sprite;
				written += 1;
			}
		} catch (error) {
			manifest.failures.push({ error: (error as Error).message, item: id });
		}
	}
	return written;
}
