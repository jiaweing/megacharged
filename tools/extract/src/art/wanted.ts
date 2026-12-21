import type { UiArtGroup } from "@mocodb/game-data/art";
import type { CellValue } from "../csv";
import { GEAR } from "../import/creatures";
import { BATTLE_KITS } from "../import/kits";
import { type ExtractedData, str } from "../import/load";
import { BATTLE_SCENES, sceneMapName } from "../import/scene-release";

/**
 * Which sprites and maps the art step draws: every sprite a game table points
 * at in an IconAsset column, the map legend glyphs and world art of the UI,
 * and one top-down base per map used by a battle scene.
 */

export type SpriteRole = "cover" | "icon" | "ui";

export interface WantedSprite {
	/** "ui.sc#icon_weapon_baseball_bat" */
	id: string;
	role: SpriteRole;
}

export interface WantedMap {
	/** Sprite id of the scenic art of a scene using this map, for its palette. */
	cover?: string;
	map: string;
}

export const RESOURCES = "csv_logic/resources";
export const LOOT_PROFILES = "csv_logic/loot_profiles";

const ASSET_REF = /^sc\/([^#/]+\.sc)#(.+)$/;

/** "sc/ui.sc#icon_x" to the sprite id "ui.sc#icon_x". */
export function spriteRef(value: CellValue | undefined): string | undefined {
	const match = ASSET_REF.exec(str(value) ?? "");
	return match ? `${match[1]}#${match[2]}` : undefined;
}

export const spriteKey = (role: SpriteRole, id: string): string =>
	`${role}:${id}`;

/**
 * UI exports of ui.sc served as map glyphs and world icons, by export name
 * prefix (or exact name), with the short name they get in the API.
 */
const UI_NAMES: {
	group: UiArtGroup;
	match: string;
	prefix: boolean;
	short: string;
}[] = [
	{ group: "glyph", match: "battle_map_icon_", prefix: true, short: "" },
	{ group: "glyph", match: "map_icon_", prefix: true, short: "" },
	{ group: "glyph", match: "icon_map_event_", prefix: true, short: "event_" },
	{ group: "glyph", match: "icon_chest", prefix: false, short: "chest" },
	{ group: "world", match: "icon_world_", prefix: true, short: "" },
];

/** API name ("glyph-teleport-locked") and group of a UI export, if it is one. */
export function uiName(
	exportName: string
): { group: UiArtGroup; name: string; short: string } | undefined {
	for (const rule of UI_NAMES) {
		const hit = rule.prefix
			? exportName.startsWith(rule.match)
			: exportName === rule.match;
		if (hit) {
			const short = rule.prefix
				? `${rule.short}${exportName.slice(rule.match.length)}`
				: rule.short;
			return {
				group: rule.group,
				name: `${rule.group}-${short.toLowerCase().replace(/_/g, "-")}`,
				short,
			};
		}
	}
}

/** resources.csv types that are player currencies, shown with UI icons. */
export const CURRENCY_TYPES = new Set([
	"Meta",
	"PvpPoint",
	"ClassToken",
	"Resource",
]);
/**
 * Of type Resource only coins and Merch Credits (SkinToken, a daily job
 * reward) are currencies; the rest are monster drops.
 */
export const CURRENCY_RESOURCES = new Set(["Coin", "SkinToken"]);

export const isCurrency = (name: string, type: string | undefined): boolean =>
	type === "Resource"
		? CURRENCY_RESOURCES.has(name)
		: CURRENCY_TYPES.has(type ?? "");

/**
 * The player currencies of resources.csv. A currency-typed row that carries
 * the text of a monster drop is an internal counter with placeholder text and
 * art (the job chest points borrow "Heavy Horn"), so it is left out.
 */
export function currencyEntries(data: ExtractedData) {
	const { entries } = data.table(RESOURCES);
	const typeOf = (entry: (typeof entries)[number]) => str(entry.rows[0]?.Type);
	const dropTexts = new Set(
		entries
			.filter((entry) => !isCurrency(entry.name, typeOf(entry)))
			.map((entry) => str(entry.rows[0]?.TID))
	);
	return entries.filter(
		(entry) =>
			isCurrency(entry.name, typeOf(entry)) &&
			!dropTexts.has(str(entry.rows[0]?.TID) ?? "")
	);
}

const WORLD_ICON = /^icon_world_/;
const UI_COVER = /^world_image_/;
/** Loading screens per world theme (loading_screens.sc). */
const LOADING_COVER = /^loading_screen_(?!bottom|debug)/;

const ICON_TABLES = [GEAR, RESOURCES] as const;

type Want = (role: SpriteRole, id: string | undefined) => void;

/**
 * IconAsset of every gear, resource and battle kit row (a weapon shows its
 * kit's icon, kit-weapons.ts), and currency icons as UI art.
 */
function wantTableIcons(data: ExtractedData, want: Want): void {
	for (const table of ICON_TABLES) {
		for (const entry of data.table(table).entries) {
			for (const row of entry.rows) {
				want("icon", spriteRef(row.IconAsset));
			}
		}
	}
	for (const entry of data.optionalTable(BATTLE_KITS).entries) {
		want("icon", spriteRef(entry.rows[0]?.IconAsset));
	}
	for (const entry of currencyEntries(data)) {
		want("ui", spriteRef(entry.rows[0]?.IconAsset));
	}
}

/** Scenic art of every battle scene, and the maps those scenes use. */
function wantScenes(data: ExtractedData, want: Want): WantedMap[] {
	const maps = new Map<string, WantedMap>();
	for (const entry of data.table(BATTLE_SCENES).entries) {
		const row = entry.rows[0] ?? {};
		const cover = spriteRef(row.IconAsset);
		want("cover", cover);
		const map = sceneMapName(row);
		if (map && data.map(map) && !maps.get(map)?.cover) {
			maps.set(map, { cover, map });
		}
	}
	return [...maps.values()].sort((a, b) => a.map.localeCompare(b.map));
}

/** Map glyphs and world art of ui.sc, and the loading screens. */
function wantUiSprites(
	exportsOf: (file: string) => string[],
	want: Want
): void {
	for (const name of exportsOf("ui.sc")) {
		if (uiName(name)) {
			want("ui", `ui.sc#${name}`);
		}
		if (WORLD_ICON.test(name)) {
			want("icon", `ui.sc#${name}`);
		} else if (UI_COVER.test(name)) {
			want("cover", `ui.sc#${name}`);
		}
	}
	for (const name of exportsOf("loading_screens.sc")) {
		if (LOADING_COVER.test(name)) {
			want("cover", `loading_screens.sc#${name}`);
		}
	}
}

export function wantedArt(
	data: ExtractedData,
	exportsOf: (file: string) => string[]
): { maps: WantedMap[]; sprites: WantedSprite[] } {
	const sprites = new Map<string, WantedSprite>();
	const want: Want = (role, id) => {
		if (id) {
			sprites.set(spriteKey(role, id), { id, role });
		}
	};
	wantTableIcons(data, want);
	const maps = wantScenes(data, want);
	wantUiSprites(exportsOf, want);
	return {
		maps,
		sprites: [...sprites.values()].sort((a, b) => a.id.localeCompare(b.id)),
	};
}
