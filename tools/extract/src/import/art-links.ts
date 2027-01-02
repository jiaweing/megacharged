import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type {
	StoredArt,
	StoredArtImage,
	StoredMapArt,
	StoredModel,
	UiArtGroup,
} from "@mocodb/game-data/art";
import { itemArtName } from "@mocodb/game-data/daily-jobs";
import type {
	AreaData,
	CreatureData,
	EventData,
	LandmarkData,
} from "@mocodb/game-data/entity";
import { displayName } from "@mocodb/game-data/text";

import { ART_DIR } from "../art/art-files";
import type { ArtManifest } from "../art/extract-art";
import {
	currencyEntries,
	RESOURCES,
	spriteKey,
	spriteRef,
	uiName,
} from "../art/wanted";
import { COSMETICS_TABLE } from "../cosmetics";
import { MODEL_MANIFEST, type ModelManifest } from "../models/manifest";
import { chaosBases } from "./chaos";
import { GEAR } from "./creatures";
import { dropIcon } from "./drop-icon";
import { emoteIcons } from "./emote-icons";
import type { DraftEntity } from "./entity-factory";
import { GEAR_RECORD_KINDS, ICON_ONLY_GEAR_KINDS } from "./gear";
import { weaponIconAssets } from "./kit-weapons";
import { type ExtractedData, str } from "./load";
import { GEAR_MUTATIONS } from "./mutations";
import { BATTLE_SCENES } from "./scene-release";

/**
 * Links the drawn art (art/manifest.json of the art step) to records by the
 * game's own keys:
 * - gear: the IconAsset of its gear.csv row; a weapon of a battle kit the
 *   kit's own (kit-weapons.ts);
 * - areas and rifts: the IconAsset of their battle_scenes.csv row (scenic
 *   cover) and the map base of their map;
 * - monsters, bosses, events, friendlies: the icon of the item their character drops
 *   (characters.LootProfile, loot_profiles.Resources, resources.IconAsset);
 *   chaos monsters drop nothing with a picture and take their base
 *   monster's icon with the chaos sign instead (chaos.ts);
 * - emotes: the IconAsset of the gear.csv row they name, when it is a picture
 *   of them (emote-icons.ts);
 * - mutations: the IconAsset of the gear.csv row they name;
 * - landmarks: the cover of their area;
 * - materials: the IconAsset of their resources.csv row;
 * - worlds: the world icon and art named after the world (WORLD_ART).
 */

export interface UiArtDraft {
	art: StoredArtImage;
	group: UiArtGroup;
	label: string;
	name: string;
}

/**
 * The UI art names differ from the WorldType keys: the art uses the world's
 * theme (bug, dragon, moco). Loading screens use the WorldType name itself.
 */
export const WORLD_ART: Record<string, { cover: string; icon?: string }> = {
	Beetle: { cover: "ui.sc#world_image_bug", icon: "ui.sc#icon_world_bug" },
	Cat: { cover: "ui.sc#world_image_cat", icon: "ui.sc#icon_world_cat" },
	Dragonling: {
		cover: "ui.sc#world_image_dragon",
		icon: "ui.sc#icon_world_dragon",
	},
	Homeworld: { cover: "ui.sc#world_image_moco", icon: "ui.sc#icon_world_moco" },
	/**
	 * The dojos' world has no world icon or world image in the UI; the game
	 * shows its own dojo loading screen when a dojo opens.
	 */
	MocoGym: { cover: "loading_screens.sc#loading_screen_dojo_01" },
};

/**
 * The game's prefab of the invasion portals: an effect with no mesh, so its
 * model is empty (0 triangles) and the portals drop nothing with a picture.
 */
const PORTAL_PREFAB_MODEL = "invasionportal";
/** The map's glyph of the invasion portal events, the game's picture of a portal. */
const PORTAL_ICON = "ui.sc#icon_map_event_invasion_portals";

export function loadArtManifest(dataDir: string): ArtManifest | undefined {
	const path = join(dataDir, ART_DIR, "manifest.json");
	return existsSync(path)
		? (JSON.parse(readFileSync(path, "utf8")) as ArtManifest)
		: undefined;
}

const image = (
	manifest: ArtManifest,
	role: "cover" | "icon" | "ui",
	id: string | undefined
): StoredArtImage | undefined => {
	const sprite = id ? manifest.sprites[spriteKey(role, id)] : undefined;
	return sprite
		? { files: sprite.files, height: sprite.height, width: sprite.width }
		: undefined;
};

/**
 * The icon of a chaos monster, from its first chaos character: the chaos
 * icon when it was drawn (its base's icon with the chaos sign, or the sign
 * alone for a base without an icon), else the plain icon of its base, so a
 * missing sign never leaves a broken or empty picture. Undefined for any
 * other record.
 */
function chaosIconOf(
	data: ExtractedData,
	manifest: ArtManifest,
	characters: string[]
): StoredArtImage | undefined {
	const bases = chaosBases(data);
	const chaos = characters
		.map((character) => bases.get(character))
		.find(Boolean);
	return chaos
		? (image(manifest, "icon", chaos.icon) ??
				image(manifest, "icon", chaos.baseIcon))
		: undefined;
}

const creatureCharacters = (entity: DraftEntity): string[] => {
	if (entity.kind === "event") {
		return [(entity.data as EventData).character];
	}
	return (entity.data as CreatureData).variants.map((v) => v.character);
};

/** The icon of a gear.csv row. */
const gearIcon = (
	data: ExtractedData,
	manifest: ArtManifest,
	row: string | undefined
): StoredArtImage | undefined =>
	image(manifest, "icon", spriteRef(data.table(GEAR).row(row)?.IconAsset));

function artOf(
	data: ExtractedData,
	manifest: ArtManifest,
	entity: DraftEntity
): StoredArt | undefined {
	switch (entity.kind) {
		case "weapon":
			return {
				icon: weaponIconAssets(data, entity.key)
					.map((icon) => image(manifest, "icon", spriteRef(icon)))
					.find((art) => art !== undefined),
			};
		case "gadget":
		case "passive":
		case "upgradeCore":
			return { icon: gearIcon(data, manifest, entity.key) };
		case "emote": {
			const item = data.optionalTable(COSMETICS_TABLE).row(entity.key);
			const icon = emoteIcons(data).get(str(item?.gearName) ?? "");
			return { icon: image(manifest, "icon", spriteRef(icon)) };
		}
		case "mutation": {
			const row = data.optionalTable(GEAR_MUTATIONS).row(entity.key);
			return { icon: gearIcon(data, manifest, str(row?.TargetGear)) };
		}
		case "landmark": {
			const { area } = entity.data as LandmarkData;
			return {
				cover: image(
					manifest,
					"cover",
					spriteRef(data.table(BATTLE_SCENES).row(area?.key)?.IconAsset)
				),
			};
		}
		case "area":
		case "rift": {
			const { scene } = entity.data as AreaData;
			const map: StoredMapArt | undefined = manifest.maps[scene];
			return {
				cover: image(
					manifest,
					"cover",
					spriteRef(data.table(BATTLE_SCENES).row(entity.key)?.IconAsset)
				),
				map: map
					? {
							files: map.files,
							height: map.height,
							palette: map.palette,
							pixelsPerTile: map.pixelsPerTile,
							width: map.width,
						}
					: undefined,
			};
		}
		case "monster":
		case "boss":
		case "event":
		case "friendly": {
			const characters = creatureCharacters(entity);
			const icon = characters
				.map((character) => dropIcon(data, character))
				.find(Boolean);
			return {
				icon:
					chaosIconOf(data, manifest, characters) ??
					image(manifest, "icon", icon),
			};
		}
		case "material":
			return {
				icon: image(
					manifest,
					"icon",
					spriteRef(data.table(RESOURCES).row(entity.key)?.IconAsset)
				),
			};
		case "world": {
			const named = WORLD_ART[entity.key];
			return named
				? {
						cover: image(manifest, "cover", named.cover),
						icon: named.icon ? image(manifest, "icon", named.icon) : undefined,
					}
				: undefined;
		}
		default:
			return;
	}
}

const clean = (art: StoredArt | undefined): StoredArt | undefined => {
	const kept = Object.fromEntries(
		Object.entries(art ?? {}).filter(([, value]) => value !== undefined)
	) as StoredArt;
	return Object.keys(kept).length > 0 ? kept : undefined;
};

export function loadModelManifest(dataDir: string): ModelManifest | undefined {
	const path = join(dataDir, ART_DIR, MODEL_MANIFEST);
	return existsSync(path)
		? (JSON.parse(readFileSync(path, "utf8")) as ModelManifest)
		: undefined;
}

/**
 * The model manifest an import may use. A missing one would unlink every
 * model and let the art prune delete the 3D files, so it is refused unless
 * the caller says plainly to import without models.
 */
export function requireModelManifest(
	models: ModelManifest | undefined,
	version: string,
	withoutModels: boolean
): ModelManifest | undefined {
	if (!(models || withoutModels)) {
		throw new Error(
			"art/models.json is missing: run the models step first, or pass --without-models to import with no 3D models"
		);
	}
	if (models && models.gameVersion !== version) {
		throw new Error(
			`art/models.json is for ${models.gameVersion}, not ${version}`
		);
	}
	return models;
}

/**
 * The characters.csv rows a record is made of, by the record's own data
 * whatever its kind: its `character`, then the `character` of each of its
 * `variants` (in their order), then its `characters`. A monster, boss or
 * event has these, and so does any new kind of character record, which so
 * gets its model with no change here.
 */
export function recordCharacters(entity: Pick<DraftEntity, "data">): string[] {
	const data = (entity.data ?? {}) as {
		character?: unknown;
		characters?: unknown;
		variants?: unknown;
	};
	const out: string[] = [];
	const add = (value: unknown) => {
		if (typeof value === "string" && value && !out.includes(value)) {
			out.push(value);
		}
	};
	add(data.character);
	if (Array.isArray(data.variants)) {
		for (const variant of data.variants) {
			add((variant as { character?: unknown } | null)?.character);
		}
	}
	if (Array.isArray(data.characters)) {
		for (const character of data.characters) {
			add(character);
		}
	}
	return out;
}

/**
 * The 3D model of a record: for player gear the model of its gear.csv row;
 * for a weapon skin or its golden variant the model made for its key; for
 * any other record the model of its first character (recordCharacters) that
 * has one. A model with no triangles (an effect-only prefab) would show an
 * empty 3D viewer, so it is never linked.
 */
export function modelOf(
	models: ModelManifest | undefined,
	entity: DraftEntity
): StoredModel | undefined {
	for (const name of linkedModels(models, entity)) {
		const model = models?.models[name];
		if (model && model.triangles !== 0) {
			return {
				animated: model.animated,
				bytes: model.bytes,
				file: model.file,
			};
		}
	}
}

/** Kinds whose model the models step files under `cosmetics` by record key. */
const COSMETIC_MODEL_KINDS: ReadonlySet<string> = new Set([
	"outfit",
	"ride",
	"weaponSkin",
]);

/** The model names a record links to, in modelOf's order, empty ones too. */
function linkedModels(
	models: ModelManifest | undefined,
	entity: DraftEntity
): string[] {
	if (!models) {
		return [];
	}
	let names: string[];
	let links: Record<string, string>;
	if (ICON_ONLY_GEAR_KINDS.has(entity.kind)) {
		return [];
	}
	if (GEAR_RECORD_KINDS.has(entity.kind)) {
		names = [entity.key];
		links = models.gear ?? {};
	} else if (COSMETIC_MODEL_KINDS.has(entity.kind)) {
		names = [entity.key];
		links = models.cosmetics ?? {};
	} else {
		names = recordCharacters(entity);
		links = models.characters;
	}
	return names
		.filter((name) => Object.hasOwn(links, name))
		.map((name) => links[name] ?? "")
		.filter((name) => Object.hasOwn(models.models, name));
}

/**
 * The portal glyph for a creature record with no icon of its own whose
 * characters use the game's invasion portal prefab.
 */
function portalIcon(
	manifest: ArtManifest,
	entity: DraftEntity,
	models: ModelManifest | undefined
): StoredArtImage | undefined {
	return CREATURE_ART_KINDS.has(entity.kind) &&
		linkedModels(models, entity).includes(PORTAL_PREFAB_MODEL)
		? image(manifest, "ui", PORTAL_ICON)
		: undefined;
}

const CREATURE_ART_KINDS = new Set(["monster", "boss", "event", "friendly"]);

/** Sets `art` on every entity that has some. */
export function linkEntityArt(
	data: ExtractedData,
	manifest: ArtManifest,
	entities: DraftEntity[],
	models?: ModelManifest
): void {
	for (const entity of entities) {
		const own = artOf(data, manifest, entity);
		const art = clean({
			...own,
			icon: own?.icon ?? portalIcon(manifest, entity, models),
			model: modelOf(models, entity),
		});
		if (art) {
			entity.art = art;
		}
	}
}

const UNDERSCORES = /_/g;
const FIRST_LETTER = /^./;

const words = (short: string): string =>
	short
		.replace(UNDERSCORES, " ")
		.replace(FIRST_LETTER, (first) => first.toUpperCase());

/**
 * Map legend glyphs and world icons from the UI, and the currencies of
 * resources.csv (labelled with their English name), and the icon of every
 * item that released daily jobs ask for (`jobItems`, resources.csv keys), as
 * group "item" named by itemArtName.
 */
export function uiArt(
	data: ExtractedData,
	manifest: ArtManifest,
	jobItems: Iterable<string> = []
): UiArtDraft[] {
	const items = new Map<string, UiArtDraft>();
	for (const sprite of Object.values(manifest.sprites)) {
		const named =
			sprite.role === "ui" ? uiName(sprite.id.split("#")[1] ?? "") : undefined;
		if (named) {
			items.set(named.name, {
				art: {
					files: sprite.files,
					height: sprite.height,
					width: sprite.width,
				},
				group: named.group,
				label: words(named.short),
				name: named.name,
			});
		}
	}
	for (const entry of currencyEntries(data)) {
		const row = entry.rows[0] ?? {};
		const label = data.text(row.TID);
		const art = image(manifest, "ui", spriteRef(row.IconAsset));
		if (!(art && label)) {
			continue;
		}
		const name = `currency-${entry.name.toLowerCase()}`;
		items.set(name, {
			art,
			group: "currency",
			label: displayName(label),
			name,
		});
	}
	for (const key of jobItems) {
		const row = data.table(RESOURCES).row(key);
		const label = data.text(row?.TID);
		const art = image(manifest, "icon", spriteRef(row?.IconAsset));
		if (!(art && label)) {
			continue;
		}
		const name = itemArtName(key);
		items.set(name, { art, group: "item", label: displayName(label), name });
	}
	return [...items.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Adds the file names of one picture, or of a record's whole art, to a set. */
export function addArtFiles(
	files: Set<string>,
	art: StoredArt | StoredArtImage | undefined
): void {
	if (!art) {
		return;
	}
	if ("files" in art) {
		for (const file of Object.values(art.files)) {
			files.add(file);
		}
		return;
	}
	addArtFiles(files, art.icon);
	addArtFiles(files, art.cover);
	addArtFiles(files, art.map);
	if (art.model) {
		files.add(art.model.file);
	}
}

/** Every art file a set of released records and UI items needs. */
export function neededFiles(
	entities: DraftEntity[],
	ui: UiArtDraft[]
): Set<string> {
	const files = new Set<string>();
	for (const entity of entities) {
		if (entity.released) {
			addArtFiles(files, entity.art);
		}
	}
	for (const item of ui) {
		addArtFiles(files, item.art);
	}
	return files;
}
