import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { ART_HASH_LENGTH } from "../src/art/art-files";
import type { ArtManifest } from "../src/art/extract-art";
import { type DraftEntity, draftEntity } from "../src/import/entity-factory";
import { ExtractedData } from "../src/import/load";
import { tempDir } from "./helpers";

/* Made-up tables, sprites and records in the shape run.ts writes. */

const TABLES: Record<
	string,
	{ name: string; rows: Record<string, unknown>[] }[]
> = {
	battle_scenes: [
		{
			name: "w01_meadow",
			rows: [
				{
					IconAsset: "sc/maps.sc#mapbg_meadow",
					SceneJSON: "scene/W01_Meadow.json",
				},
			],
		},
		{
			name: "w01_meadow_night",
			rows: [{ IconAsset: "", SceneJSON: "scene/W01_Meadow.json" }],
		},
		{ name: "w09_nomap", rows: [{ SceneJSON: "scene/w09_nomap.json" }] },
	],
	characters: [
		{ name: "Grub", rows: [{ LootProfile: "GrubLoot" }] },
		{ name: "GrubElite", rows: [{ LootProfile: "GrubLoot" }] },
		{ name: "Ghost", rows: [{ LootProfile: "Nothing" }] },
	],
	gear: [
		{ name: "Sword", rows: [{ IconAsset: "sc/ui.sc#icon_weapon_sword" }] },
		{ name: "Shield", rows: [{ IconAsset: "" }] },
	],
	loot_profiles: [
		{
			name: "GrubLoot",
			rows: [{ Resources: "Coin" }, { Resources: "GrubHorn" }],
		},
	],
	resources: [
		{
			name: "Coin",
			rows: [
				{ IconAsset: "sc/ui.sc#icon_coin", TID: "TID_COIN", Type: "Resource" },
			],
		},
		{
			name: "GrubHorn",
			rows: [
				{
					IconAsset: "sc/ui.sc#icon_grub_horn",
					TID: "TID_GRUB_HORN",
					Type: "Resource",
				},
			],
		},
		{
			/* An internal counter that borrows the drop's text and icon. */
			name: "ChestPoint",
			rows: [
				{
					IconAsset: "sc/ui.sc#icon_grub_horn",
					TID: "TID_GRUB_HORN",
					Type: "Meta",
				},
			],
		},
		{
			name: "Gems",
			rows: [{ IconAsset: "sc/ui.sc#icon_gem", TID: "TID_GEMS", Type: "Meta" }],
		},
	],
};

/** Writes the made-up tables to a temp folder and opens it like import.ts does. */
export function writeData(): ExtractedData {
	const dir = tempDir();
	const write = (path: string, value: unknown) => {
		mkdirSync(dirname(join(dir, path)), { recursive: true });
		writeFileSync(join(dir, path), JSON.stringify(value));
	};
	write("manifest.json", { gameVersion: "1.0.0", worlds: [] });
	write("localization/en.json", {
		TID_COIN: "<c1>COINS</c>",
		TID_GEMS: "Gems",
		TID_GRUB_HORN: "Grub Horn",
	});
	for (const [name, entries] of Object.entries(TABLES)) {
		write(`tables/csv_logic/${name}.json`, entries);
	}
	write("maps/w01_meadow.json", { height: 2, name: "w01_meadow", width: 2 });
	return new ExtractedData(dir);
}

/**
 * A file name as the art step writes it (a content hash plus ".webp"), made
 * from a label so a test can name the file it means.
 */
export const artFile = (label: string): string =>
	`${createHash("sha256").update(label).digest("hex").slice(0, ART_HASH_LENGTH)}.webp`;

/** The fixture map's file. */
export const MAP_FILE = artFile("map");

export const picture = (name: string) => ({
	files: { "96": artFile(`${name}96`), "256": artFile(`${name}256`) },
	height: 50,
	width: 50,
});

/** art/manifest.json of the made-up game: sprites by role and one map. */
export function manifestFor(): ArtManifest {
	const sprite = (role: "cover" | "icon" | "ui", id: string, name: string) => ({
		[`${role}:${id}`]: { ...picture(name), id, role },
	});
	return {
		createdAt: "",
		failures: [],
		gameVersion: "1.0.0",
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
				pixelsPerTile: 16,
				width: 32,
			},
		},
		sprites: {
			...sprite("icon", "ui.sc#icon_weapon_sword", "sword"),
			...sprite("icon", "ui.sc#icon_grub_horn", "horn"),
			...sprite("cover", "maps.sc#mapbg_meadow", "meadow"),
			...sprite("icon", "ui.sc#icon_world_bug", "bug"),
			...sprite("cover", "ui.sc#world_image_bug", "bugcover"),
			...sprite("ui", "ui.sc#icon_coin", "coin"),
			...sprite("ui", "ui.sc#icon_grub_horn", "horn"),
			...sprite("ui", "ui.sc#battle_map_icon_teleport_locked", "teleport"),
		},
		spritesWithoutPixels: [],
		tools: {},
	};
}

const RELEASED = { released: true, rule: "fixture" };
export const draft = (
	kind: DraftEntity["kind"],
	key: string,
	data: unknown,
	released = true
) =>
	draftEntity({
		data: data as DraftEntity["data"],
		gameVersion: "1.0.0",
		key,
		kind,
		name: key,
		release: released ? RELEASED : { released: false, rule: "fixture" },
	});

/**
 * Records of every kind the art links to, not yet linked: gear, an area, a
 * monster, an event, worlds and one hidden monster.
 */
export const draftRecords = (): DraftEntity[] => [
	draft("weapon", "Sword", { gearType: "Weapon", levels: [] }),
	draft("gadget", "Shield", { gearType: "Gadget", levels: [] }),
	draft("area", "w01_meadow", {
		scene: "w01_meadow",
		sceneType: "OpenWorld",
	}),
	draft("monster", "Grub", {
		spawns: [],
		variants: [{ character: "Ghost" }, { character: "GrubElite" }],
	}),
	draft("event", "GhostEvent", { character: "Ghost", spawns: [] }),
	draft("world", "Beetle", { areas: [] }),
	draft("world", "MocoGym", { areas: [] }),
	draft(
		"monster",
		"Hidden",
		{ spawns: [], variants: [{ character: "Grub" }] },
		false
	),
];
