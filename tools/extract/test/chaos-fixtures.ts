import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import sharp from "sharp";

import { ART_DIR, ART_FILES_DIR } from "../src/art/art-files";
import { writeChaosIcons } from "../src/art/chaos-icons";
import type { ArtManifest } from "../src/art/extract-art";
import { loadArtManifest } from "../src/import/art-links";
import { ExtractedData } from "../src/import/load";
import { tempDir } from "./helpers";

/* Pictures and a made-up game for the chaos icon tests. */

export const RED = { b: 0, g: 0, r: 255 };
export const BLUE = { b: 255, g: 0, r: 0 };

/** A WebP square of one colour, as the art step would have written it. */
export const solidWebp = (
	size: number,
	colour: { b: number; g: number; r: number }
): Promise<Buffer> =>
	sharp({
		create: {
			background: { ...colour, alpha: 1 },
			channels: 4,
			height: size,
			width: size,
		},
	})
		.webp()
		.toBuffer();

/** The colour of one pixel of a picture file. */
export async function pixel(
	file: string,
	x: number,
	y: number
): Promise<{ b: number; g: number; r: number }> {
	const { data, info } = await sharp(file)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const at = (y * info.width + x) * info.channels;
	return { b: data[at + 2] ?? 0, g: data[at + 1] ?? 0, r: data[at] ?? 0 };
}

export const filesDir = (data: ExtractedData): string =>
	join(data.dir, ART_DIR, ART_FILES_DIR);

/**
 * Writes a picture for every file the art manifest of a data folder names
 * (blue for the chaos sign, red for the rest; the real files are not in the
 * repo), then draws the chaos icons from them. Returns the updated manifest.
 */
export async function writeArtFiles(data: ExtractedData): Promise<ArtManifest> {
	const manifest = loadArtManifest(data.dir);
	if (!manifest) {
		throw new Error(`no art manifest in ${data.dir}`);
	}
	const dir = filesDir(data);
	mkdirSync(dir, { recursive: true });
	for (const sprite of Object.values(manifest.sprites)) {
		const colour = sprite.role === "ui" ? BLUE : RED;
		for (const [size, name] of Object.entries(sprite.files)) {
			// biome-ignore lint/performance/noAwaitInLoops: a few small files
			writeFileSync(join(dir, name), await solidWebp(Number(size), colour));
		}
	}
	await writeChaosIcons(data, manifest, dir);
	return manifest;
}

/**
 * A made-up game: Brute drops a horn with an icon; Chaos Brute is built on
 * Brute's model (pf_brute_chaos next to pf_brute_base) and on a tutorial
 * copy of it; Chaos Ghost is built on Ghost, which drops nothing with a
 * picture; Chaos Wisp has no base at all.
 */
const TABLES: Record<
	string,
	{ name: string; rows: Record<string, unknown>[] }[]
> = {
	characters: [
		{
			name: "BruteTutorial",
			rows: [{ GraphicsAsset: "sc3d/pf_brute_tutorial", TID: "TID_BRUTE_T" }],
		},
		{
			name: "Brute",
			rows: [
				{
					EventType: "Brute",
					GraphicsAsset: "sc3d/pf_brute_base",
					LootProfile: "BruteLoot",
					TID: "TID_BRUTE",
				},
			],
		},
		{
			name: "ChaosBrute",
			rows: [
				{
					EventType: "Chaos_Brute",
					GraphicsAsset: "sc3d/pf_brute_chaos",
					IsChaosMonster: true,
					LootProfile: "ChaosInvaderBoss",
					TID: "TID_CHAOS_BRUTE",
				},
			],
		},
		{
			name: "Ghost",
			rows: [{ GraphicsAsset: "sc3d/pf_ghost", TID: "TID_GHOST" }],
		},
		{
			name: "ChaosGhost",
			rows: [
				{
					GraphicsAsset: "sc3d/pf_ghost_chaos",
					IsChaosMonster: true,
					TID: "TID_CHAOS_GHOST",
				},
			],
		},
		{
			name: "ChaosWisp",
			rows: [
				{
					GraphicsAsset: "sc3d/pf_wisp",
					IsChaosMonster: true,
					TID: "TID_CHAOS_WISP",
				},
			],
		},
	],
	loot_profiles: [
		{ name: "BruteLoot", rows: [{ Resources: "BruteHorn" }] },
		{ name: "ChaosInvaderBoss", rows: [{ Resources: "ChaosShard" }] },
	],
	resources: [
		{
			name: "BruteHorn",
			rows: [{ IconAsset: "sc/ui.sc#icon_brute_horn", Type: "Resource" }],
		},
		{ name: "ChaosShard", rows: [{ Type: "Resource" }] },
	],
};

export const BRUTE_ICON = "ui.sc#icon_brute_horn";

/** Writes the made-up game to a temp folder and opens it like import.ts does. */
export function writeChaosData(): ExtractedData {
	const dir = tempDir();
	const write = (path: string, value: unknown) => {
		mkdirSync(dirname(join(dir, path)), { recursive: true });
		writeFileSync(join(dir, path), JSON.stringify(value));
	};
	write("manifest.json", { gameVersion: "1.0.0", worlds: [] });
	write("localization/en.json", {
		TID_BRUTE: "Brute",
		TID_BRUTE_T: "Brute",
		TID_CHAOS_BRUTE: "Chaos Brute",
		TID_CHAOS_GHOST: "Chaos Ghost",
		TID_CHAOS_WISP: "Chaos Wisp",
		TID_GHOST: "Ghost",
	});
	for (const [name, entries] of Object.entries(TABLES)) {
		write(`tables/csv_logic/${name}.json`, entries);
	}
	return new ExtractedData(dir);
}
