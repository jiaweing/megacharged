import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { ART_DIR, ART_FILES_DIR, ART_HASH_LENGTH } from "../src/art/art-files";
import { MODEL_MANIFEST } from "../src/models/manifest";
import { STILL_MANIFEST, STILL_RULE } from "../src/stills/manifest";
import { area, entry, writeExtract } from "./import-fixtures";

/*
 * A made-up game with art from all three manifests the import reads, for
 * the tests of the art file names: a weapon with an icon and an area with a
 * map picture (art/manifest.json), and a monster with a 3D model
 * (art/models.json) and the still of that model (art/stills.json). Nothing
 * here comes from the real game.
 */

const hash = (label: string): string =>
	createHash("sha256").update(label).digest("hex").slice(0, ART_HASH_LENGTH);

/** A file name as the art step writes it, made from a label. */
export const webp = (label: string): string => `${hash(label)}.webp`;
/** A file name as the models step writes it, made from a label. */
export const glb = (label: string): string => `${hash(label)}.glb`;

export const ICON_FILES = { "96": webp("sword 96"), "256": webp("sword 256") };
export const MAP_FILE = webp("meadow map");
export const MODEL_FILE = glb("grub");
export const STILL_FILES = { "1x": webp("grub 1x"), "2x": webp("grub 2x") };

/** The grub's still as the still step writes it. */
export const STILL = {
	blur: "data:image/webp;base64,UklGRg==",
	color: "#8fb379",
	files: STILL_FILES,
	height: 256,
	width: 256,
};

/** Every art file the released records of the made-up game use. */
export const GAME_FILES = [
	...Object.values(ICON_FILES),
	MAP_FILE,
	MODEL_FILE,
	...Object.values(STILL_FILES),
].sort();

/** Keys of the records that carry the art. */
export const WEAPON = "Sword";
export const AREA = "W01_MEADOW";
export const MONSTER = "TID_GRUB";

/** The three manifests by file name inside art/. */
export const MANIFESTS = {
	art: "manifest.json",
	models: MODEL_MANIFEST,
	stills: STILL_MANIFEST,
} as const;
export type ManifestName = keyof typeof MANIFESTS;

const manifestPath = (dir: string, manifest: ManifestName): string =>
	join(dir, ART_DIR, MANIFESTS[manifest]);

/**
 * Sets a value as an own key of an object, as JSON.parse does: a plain
 * assignment to "__proto__" would change the prototype and write no key.
 */
export function ownKey(target: object, key: string, value: unknown): void {
	Object.defineProperty(target, key, {
		configurable: true,
		enumerable: true,
		value,
		writable: true,
	});
}

/**
 * Rewrites one value in a JSON file: `path` names the object inside the
 * file, `key` the key to set there.
 */
export function craftFile(
	file: string,
	path: string[],
	key: string,
	value: unknown
): void {
	const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
	let target = parsed;
	for (const step of path) {
		target = (target as Record<string, unknown>)[step];
	}
	if (typeof target !== "object" || target === null) {
		throw new Error(`${file} has no object at ${path.join(".")}`);
	}
	ownKey(target, key, value);
	writeFileSync(file, JSON.stringify(parsed));
}

/** Rewrites one value in a manifest of a data folder, as a crafted hand-over would. */
export const craft = (
	dir: string,
	manifest: ManifestName,
	path: string[],
	key: string,
	value: unknown
): void => craftFile(manifestPath(dir, manifest), path, key, value);

/** Rewrites the text of one manifest, for values JSON.stringify cannot write. */
export function craftText(
	dir: string,
	manifest: ManifestName,
	change: (text: string) => string
): void {
	const file = manifestPath(dir, manifest);
	const before = readFileSync(file, "utf8");
	const after = change(before);
	if (after === before) {
		throw new Error(`${MANIFESTS[manifest]} was not changed`);
	}
	writeFileSync(file, after);
}

/** Where each manifest keeps a file name of the made-up game. */
export const SPRITE_FILES = ["sprites", "icon:ui.sc#icon_sword", "files"];
export const MAP_FILES = ["maps", "w01_meadow", "files"];
export const MODEL_ENTRY = ["models", "grub"];
export const STILL_ENTRY = ["stills", MODEL_FILE];
export const STILL_ENTRY_FILES = [...STILL_ENTRY, "files"];

const BACKSLASH = String.fromCharCode(92);
const LINE_BREAK = String.fromCharCode(10);
const ZERO_BYTE = String.fromCharCode(0);

/**
 * Names that are not a file of the art folder, made from a good name: each
 * would read or write somewhere else, or is not what the art steps write.
 */
export function badNames(good: string): [what: string, name: string][] {
	const dot = good.lastIndexOf(".");
	const stem = good.slice(0, dot);
	const extension = good.slice(dot);
	return [
		["the folder above", `../${good}`],
		["two folders above", `../../${good}`],
		["a folder below", `sub/${good}`],
		["an absolute path", `/${good}`],
		["a system file", "/etc/passwd"],
		["a backslash to the folder above", `..${BACKSLASH}${good}`],
		["a backslash folder", `sub${BACKSLASH}${good}`],
		["a drive letter", `C:${good}`],
		["a drive letter with a backslash", `C:${BACKSLASH}${good}`],
		["a drive letter with a slash", `C:/${good}`],
		[
			"a network share",
			`${BACKSLASH}${BACKSLASH}host${BACKSLASH}share${BACKSLASH}${good}`,
		],
		["a wrong extension", `${stem}.png`],
		["a second extension", `${good}.exe`],
		["no extension", stem],
		["an extension in capitals", `${stem}${extension.toUpperCase()}`],
		["a hash in capitals", `${stem.toUpperCase()}${extension}`],
		["a hash one digit short", good.slice(1)],
		["a hash one digit long", `0${good}`],
		["a line break after the name", `${good}${LINE_BREAK}`],
		["a zero byte after the name", `${good}${ZERO_BYTE}`],
		["a stream name after the name", `${good}:stream`],
		["a space before the name", ` ${good}`],
		["the folder itself", "."],
		["the folder above alone", ".."],
		["an empty name", ""],
	];
}

const CREATED = "2026-12-08T00:00:00.000Z";

/**
 * Writes the extracted data of one version of the made-up game, with its
 * art folder: the three manifests and every file they name. Returns the
 * data folder.
 */
export function writeArtGame(gameVersion = "1.0.0"): string {
	const data = writeExtract({
		english: {
			TID_GRUB: "Grub",
			TID_MEADOW: "Meadow",
			TID_SWORD: "Sword",
		},
		gameVersion,
		maps: { w01_meadow: { zones: ["z_grub"] } },
		tables: {
			battle_scenes: [area(AREA, { TID: "TID_MEADOW" })],
			characters: [entry("Grub", { CharacterType: "Normal", TID: MONSTER })],
			gear: [
				entry(WEAPON, {
					EstimatedXpLevel: 1,
					ForPlayer: true,
					IconAsset: "sc/ui.sc#icon_sword",
					TID: "TID_SWORD",
					Type: "Weapon",
				}),
			],
			loot_profiles: [],
			resources: [],
			zones: [entry("z_grub", { NPC: "Grub" })],
		},
	});
	const files = join(data.dir, ART_DIR, ART_FILES_DIR);
	mkdirSync(files, { recursive: true });
	for (const file of GAME_FILES) {
		writeFileSync(join(files, file), `bytes of ${file}`);
	}
	const write = (manifest: ManifestName, value: unknown) =>
		writeFileSync(manifestPath(data.dir, manifest), JSON.stringify(value));
	write("art", {
		createdAt: CREATED,
		failures: [],
		gameVersion,
		maps: {
			w01_meadow: {
				files: { full: MAP_FILE },
				height: 32,
				map: "w01_meadow",
				palette: {
					edge: "#000000",
					ground: "#111111",
					passage: "#222222",
					shade: "#333333",
				},
				pixelsPerTile: 4,
				width: 32,
			},
		},
		sprites: {
			"icon:ui.sc#icon_sword": {
				files: ICON_FILES,
				height: 8,
				id: "ui.sc#icon_sword",
				role: "icon",
				width: 8,
			},
		},
		spritesWithoutPixels: [],
		tools: {},
	});
	write("models", {
		characters: { Grub: "grub" },
		createdAt: CREATED,
		failures: [],
		gameVersion,
		models: {
			grub: {
				animated: true,
				bytes: 6,
				file: MODEL_FILE,
				from: [],
				graphTextures: 0,
				size: [1, 1, 1],
				textures: 0,
				triangles: 1,
			},
		},
		tools: {},
		unresolved: [],
	});
	write("stills", {
		createdAt: CREATED,
		failures: [],
		gameVersion,
		rule: STILL_RULE,
		stills: { [MODEL_FILE]: STILL },
		tools: { browser: "fixture" },
	});
	return data.dir;
}
