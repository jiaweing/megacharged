import { describe, expect, test } from "bun:test";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
	currencyEntries,
	isCurrency,
	spriteRef,
	uiName,
	wantedArt,
} from "../src/art/wanted";
import {
	linkEntityArt,
	loadArtManifest,
	neededFiles,
	uiArt,
} from "../src/import/art-links";
import { copyArtFiles, pruneArtFiles } from "../src/import/art-store";
import { dropIcon } from "../src/import/drop-icon";
import type { DraftEntity } from "../src/import/entity-factory";
import {
	draftRecords,
	MAP_FILE,
	manifestFor,
	picture,
	writeData,
} from "./art-link-fixtures";
import { artFile, tempDir } from "./helpers";

/* Made-up tables, sprites and records (art-link-fixtures.ts). */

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
	const entities = draftRecords();
	linkEntityArt(data, manifest, entities);
	const art = (key: string) => entities.find((e) => e.key === key)?.art;

	test("monsters get the icon of the item they drop", () => {
		expect(dropIcon(data, "Grub")).toBe("ui.sc#icon_grub_horn");
		expect(dropIcon(data, "Ghost")).toBeUndefined();
		expect(art("Grub")?.icon?.files["256"]).toBe(artFile("horn256"));
	});

	test("gear, areas and worlds link by their own keys", () => {
		expect(art("Sword")).toEqual({ icon: picture("sword") });
		expect(art("w01_meadow")?.cover?.files["96"]).toBe(artFile("meadow96"));
		expect(art("w01_meadow")?.map).toMatchObject({
			files: { full: MAP_FILE },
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

	test("the items daily jobs ask for get their game icon as UI art", () => {
		const items = uiArt(data, manifest, ["GrubHorn", "Nothing"]);
		const item = items.find((i) => i.group === "item");
		expect(items.filter((i) => i.group === "item")).toHaveLength(1);
		expect(item).toMatchObject({
			art: { files: { "256": artFile("horn256") } },
			label: "Grub Horn",
			name: "item-grubhorn",
		});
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
		expect(files.has(artFile("horn256"))).toBe(true);
		expect(files.has(MAP_FILE)).toBe(true);
		expect(files.has(artFile("coin96"))).toBe(true);
		const hidden = entities.find((e) => e.key === "Hidden");
		expect(hidden?.art?.icon?.files["256"]).toBe(artFile("horn256"));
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
