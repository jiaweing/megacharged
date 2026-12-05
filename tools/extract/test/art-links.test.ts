import { describe, expect, test } from "bun:test";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { ArtManifest } from "../src/art/extract-art";
import {
	currencyEntries,
	isCurrency,
	spriteRef,
	uiName,
	wantedArt,
} from "../src/art/wanted";
import {
	dropIcon,
	linkEntityArt,
	loadArtManifest,
	neededFiles,
	uiArt,
} from "../src/import/art-links";
import { copyArtFiles, pruneArtFiles } from "../src/import/art-store";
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

const UI_EXPORTS = [
	"battle_map_icon_teleport_locked",
	"icon_map_event_chaos",
	"battle_map_event",
	"icon_chest",
	"icon_world_bug",
	"world_image_bug",
	"icon_unrelated",
];
const LOADING_EXPORTS = [
	"loading_screen_cat_01",
	"loading_screen_bottom",
	"loading_screen_debug_x",
];

function writeData(): ExtractedData {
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

const picture = (name: string) => ({
	files: { "96": `${name}96.webp`, "256": `${name}256.webp` },
	height: 50,
	width: 50,
});

function manifestFor(): ArtManifest {
	const sprite = (role: "cover" | "icon" | "ui", id: string, name: string) => ({
		[`${role}:${id}`]: { ...picture(name), id, role },
	});
	return {
		createdAt: "",
		failures: [],
		gameVersion: "1.0.0",
		maps: {
			w01_meadow: {
				files: { full: "map.webp" },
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
const draft = (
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

describe("wanted art", () => {
	const data = writeData();
	const wanted = wantedArt(data, (file) =>
		file === "ui.sc" ? UI_EXPORTS : LOADING_EXPORTS
	);
	const ids = (role: string) =>
		wanted.sprites.filter((s) => s.role === role).map((s) => s.id);

	test("asset references and UI names follow the game's keys", () => {
		expect(spriteRef("sc/ui.sc#icon_x")).toBe("ui.sc#icon_x");
		expect(spriteRef("ui.sc#icon_x")).toBeUndefined();
		expect(uiName("battle_map_icon_teleport_locked")?.name).toBe(
			"glyph-teleport-locked"
		);
		expect(uiName("icon_map_event_chaos")?.name).toBe("glyph-event-chaos");
		/* The event banner is not a map glyph. */
		expect(uiName("battle_map_event")).toBeUndefined();
		expect(uiName("icon_world_bug")).toMatchObject({
			group: "world",
			name: "world-bug",
		});
		expect(uiName("icon_unrelated")).toBeUndefined();
		expect(isCurrency("Coin", "Resource")).toBe(true);
		expect(isCurrency("GrubHorn", "Resource")).toBe(false);
		expect(isCurrency("Gems", "Meta")).toBe(true);
	});

	test("icons, covers, UI art and maps are collected from the tables", () => {
		expect(ids("icon")).toEqual([
			"ui.sc#icon_coin",
			"ui.sc#icon_gem",
			"ui.sc#icon_grub_horn",
			"ui.sc#icon_weapon_sword",
			"ui.sc#icon_world_bug",
		]);
		expect(ids("cover")).toEqual([
			"loading_screens.sc#loading_screen_cat_01",
			"maps.sc#mapbg_meadow",
			"ui.sc#world_image_bug",
		]);
		expect(ids("ui")).toContain("ui.sc#icon_coin");
		expect(ids("ui")).toContain("ui.sc#icon_chest");
		expect(ids("ui")).not.toContain("ui.sc#icon_grub_horn");
		/* Only maps with a parsed map file, with the cover of a scene using it. */
		expect(wanted.maps).toEqual([
			{ cover: "maps.sc#mapbg_meadow", map: "w01_meadow" },
		]);
	});
});

describe("linking art to records", () => {
	const data = writeData();
	const manifest = manifestFor();
	const entities = [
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
	linkEntityArt(data, manifest, entities);
	const art = (key: string) => entities.find((e) => e.key === key)?.art;

	test("monsters get the icon of the item they drop", () => {
		expect(dropIcon(data, "Grub")).toBe("ui.sc#icon_grub_horn");
		expect(dropIcon(data, "Ghost")).toBeUndefined();
		expect(art("Grub")?.icon?.files["256"]).toBe("horn256.webp");
	});

	test("gear, areas and worlds link by their own keys", () => {
		expect(art("Sword")).toEqual({ icon: picture("sword") });
		expect(art("w01_meadow")?.cover?.files["96"]).toBe("meadow96.webp");
		expect(art("w01_meadow")?.map).toMatchObject({
			files: { full: "map.webp" },
			pixelsPerTile: 16,
			width: 32,
		});
		expect(art("Beetle")).toEqual({
			cover: picture("bugcover"),
			icon: picture("bug"),
		});
	});

	test("records without art get no art field", () => {
		for (const key of ["Shield", "GhostEvent", "MocoGym"]) {
			expect(entities.find((e) => e.key === key)).not.toHaveProperty("art");
		}
	});

	test("UI art lists glyphs and labelled currencies", () => {
		const items = uiArt(data, manifest);
		expect(items.map((i) => [i.name, i.group, i.label])).toEqual([
			["currency-coin", "currency", "Coins"],
			["glyph-teleport-locked", "glyph", "Teleport locked"],
		]);
	});

	test("a counter that borrows a drop's text is not a currency", () => {
		expect(currencyEntries(data).map((entry) => entry.name)).toEqual([
			"Coin",
			"Gems",
		]);
		const names = uiArt(data, manifest).map((item) => item.name);
		expect(names).not.toContain("currency-chestpoint");
	});

	test("only files of released records and UI items are copied", () => {
		const files = neededFiles(entities, uiArt(data, manifest));
		expect(files.has("horn256.webp")).toBe(true);
		expect(files.has("map.webp")).toBe(true);
		expect(files.has("coin96.webp")).toBe(true);
		const hidden = entities.find((e) => e.key === "Hidden");
		expect(hidden?.art?.icon?.files["256"]).toBe("horn256.webp");
		/* The hidden record's file is only needed because Grub shares it. */
		expect(neededFiles([hidden as DraftEntity], []).size).toBe(0);

		const source = join(data.dir, "art", "files");
		mkdirSync(source, { recursive: true });
		for (const file of files) {
			writeFileSync(join(source, file), file);
		}
		const target = tempDir();
		expect(copyArtFiles(data.dir, target, files)).toEqual({
			copied: files.size,
			present: 0,
		});
		expect(copyArtFiles(data.dir, target, files)).toEqual({
			copied: 0,
			present: files.size,
		});
		expect(readdirSync(target).sort()).toEqual([...files].sort());
	});

	test("art that nothing released uses any more is removed from the served folder", () => {
		const target = tempDir();
		const kept = `${"a".repeat(20)}.webp`;
		const stale = `${"b".repeat(20)}.webp`;
		for (const file of [kept, stale, "notes.txt", "short.webp"]) {
			writeFileSync(join(target, file), file);
		}
		expect(pruneArtFiles(target, new Set([kept]))).toBe(1);
		/* Only files named like the art step's output are ever removed. */
		expect(readdirSync(target).sort()).toEqual([
			kept,
			"notes.txt",
			"short.webp",
		]);
	});

	test("the manifest is read from the art folder when present", () => {
		expect(loadArtManifest(data.dir)).toBeUndefined();
		mkdirSync(join(data.dir, "art"), { recursive: true });
		writeFileSync(
			join(data.dir, "art", "manifest.json"),
			JSON.stringify(manifest)
		);
		expect(loadArtManifest(data.dir)?.gameVersion).toBe("1.0.0");
	});
});
