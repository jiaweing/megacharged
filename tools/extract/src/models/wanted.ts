import type { EntityKind } from "@mocodb/game-data/kinds";
import type { ApkSource } from "../apk-source";
import { COSMETICS_TABLE } from "../cosmetics";
import type { CsvRow } from "../csv";
import { CHARACTERS } from "../import/characters";
import { cosmeticModels } from "../import/cosmetic-items";
import { GEAR } from "../import/creatures";
import { playerGearKind } from "../import/gear";
import { kitAccess } from "../import/kits";
import { type ExtractedData, str } from "../import/load";
import { goldenKey, isWeaponSkin, skinRelease } from "../import/weapon-skins";
import { ASSET_LIST, idKind, readAssetIds, readSetIdles } from "./asset-ids";
import { type GraphOutput, readGraph } from "./graph";
import type { ModelManifest } from "./manifest";
import { readPrefab } from "./prefab";
import { type ModelFiles, modelFiles, prefabStem } from "./resolve";
import { type PrefabVariant, prefabVariant } from "./variant";

/**
 * Which models the models step makes: one per character prefab of
 * characters.csv (monsters, bosses, event and friendly characters; not the
 * player or mounts), per weapon and gadget prefab of gear.csv (passives and
 * upgrade cores keep their icons), per released weapon skin prefab of
 * cosmetics.json, with the rig and texture slots the prefab names, and a
 * golden copy of every skin (golden.ts), and per shown outfit and ride
 * (cosmetic-items.ts): an outfit's own prefab, a ride's Mount character.
 * Outfits and rides stand in their idle pose. An outfit plays the player's
 * idle (OUTFIT_IDLE), whose skeleton every outfit shares, and never a clip
 * the naming finds: its rig has none of its own, so that clip is of a
 * creature with the same word in its name, on another skeleton (the Engineer
 * outfits would take the Engineer's and fold in half). A rig whose clips the
 * naming does not find plays the idle of the prefab's animation set
 * (variant.ts): the clips the game gives it, named for another creature of
 * the same skeleton (the Incinerator plays cat_stronglaser_idle_a).
 */

export const PREFAB_EXT = ".scene_bin";

/** The player's idle clip, which every outfit plays. */
export const OUTFIT_IDLE = "sc3d/player_intro_idle.glb";

/** A prefab's files with its variant (rig and texture slots), when it reads. */
export interface WantedModel extends ModelFiles {
	/** The golden variant of a weapon skin: the gold chaos look on every material. */
	golden?: true;
	/** characters.csv GraphicsAsset ("sc3d/pf_<prefab>"). */
	/** "gear" for a weapon or gadget, which the site lights as the game's gear screen does. */
	look?: "gear";
	prefabAsset: string;
	/** Quarter turns about the up axis (convert.ts), from GEAR_TURNS. */
	turn?: number;
	variant?: PrefabVariant;
}

/**
 * characters.csv types that no character record shows: the player (whose
 * prefab is the avatar every player dresses) and mounts (the player's rides,
 * whose models the ride records get under `cosmetics`). Every other character
 * gets its model, so any record made of characters (monsters, bosses, events
 * such as the escorted Researcher, friendlies such as the hungry Geckorin)
 * finds one by its character keys (modelOf).
 */
export const MODELLESS_CHARACTER_TYPES: ReadonlySet<string> = new Set([
	"Mount",
	"Player",
]);

/** Characters that may be shown, with their prefab, in table order. */
export function characterPrefabs(data: ExtractedData): Map<string, string> {
	const out = new Map<string, string>();
	for (const entry of data.table(CHARACTERS).entries) {
		const [row] = entry.rows;
		const type = str(row?.CharacterType);
		const asset = str(row?.GraphicsAsset);
		if (type && asset && !MODELLESS_CHARACTER_TYPES.has(type)) {
			out.set(entry.name, asset);
		}
	}
	return out;
}

export const failure = (item: string, error: unknown) => ({
	error: error instanceof Error ? error.message : String(error),
	item,
});

/**
 * Reads a prefab's variant (prefab.ts, variant.ts). A prefab that does not
 * read is a failure; its model then keeps the rig the naming finds and the
 * rig's own textures.
 */
function variantReader(
	source: ApkSource,
	manifest: ModelManifest
): (graphicsAsset: string) => PrefabVariant | undefined {
	const list = source.readAsset(ASSET_LIST);
	const ids = readAssetIds(list);
	const setIdles = readSetIdles(list, ids);
	const kindOf = idKind(ids);
	const graphs = new Map<string, GraphOutput[]>();
	const outputsOf = (graph: string): GraphOutput[] => {
		let outputs = graphs.get(graph);
		if (!outputs) {
			outputs = readGraph(source.readAsset(graph));
			graphs.set(graph, outputs);
		}
		return outputs;
	};
	return (graphicsAsset) => {
		try {
			const bytes = source.readAsset(`${graphicsAsset}${PREFAB_EXT}`);
			return prefabVariant(readPrefab(bytes, kindOf), ids, outputsOf, setIdles);
		} catch (error) {
			manifest.failures.push(failure(`prefab ${graphicsAsset}`, error));
		}
	};
}

/**
 * Gear kinds whose prefab is the item itself: weapons and gadgets. Passives
 * and upgrade cores keep their game icons (ICON_ONLY_GEAR_KINDS): their
 * prefabs are the shared cartridge and smart ring, not the charm or crystal
 * the game shows.
 */
const MODEL_GEAR_KINDS: ReadonlySet<EntityKind> = new Set(["gadget", "weapon"]);

/**
 * Weapon and gadget prefabs (by stem) that convert but do not draw as their
 * item, with why; their records keep their 2D art.
 */
export const SKIPPED_GEAR_PREFABS: Readonly<Record<string, string>> = {
	really_cool_sticker:
		"the game's stand-in prefab of unfinished gear: a flat sticker, drawn as a white sheet",
};

/**
 * Gear prefabs (by stem) that lie on their side in the game's world, so the
 * site's start angle (model-stage.ts) would show an end of them: quarter
 * turns about the up axis (positive turns counterclockwise seen from above)
 * that bring the side the game's icon shows toward the camera. Their colours
 * are the game's own (one uber material with its base colour texture);
 * unturned, the Boombox shows its light grey handle and the Revitalizing
 * Mist the white cap of its spray head, which the gear screen's light draws
 * almost white.
 */
export const GEAR_TURNS: Readonly<Record<string, number>> = {
	/** The speaker side, as on the Boombox icon. */
	boombox: -1,
	/** The bottle with its arrow and the red trigger, as on the Revitalizing Mist icon. */
	single_heal: 1,
};

/**
 * The prefab a gear.csv row's model is made from: player gear only, and
 * none of the skipped prefabs.
 */
export function gearModelPrefab(row: CsvRow): string | undefined {
	const asset = str(row.GraphicsAsset);
	const kind = playerGearKind(row);
	if (!(asset && kind && MODEL_GEAR_KINDS.has(kind))) {
		return;
	}
	return Object.hasOwn(SKIPPED_GEAR_PREFABS, prefabStem(asset))
		? undefined
		: asset;
}

/**
 * Player gear with its prefab, in table order, but none of the gear of
 * battle kits players cannot unlock (the import hides it, kits.ts).
 */
export function gearPrefabs(data: ExtractedData): Map<string, string> {
	const out = new Map<string, string>();
	const kits = kitAccess(data);
	for (const entry of data.table(GEAR).entries) {
		const [row] = entry.rows;
		const prefab = row && gearModelPrefab(row);
		if (prefab && !kits.gearLocked(entry.name)) {
			out.set(entry.name, prefab);
		}
	}
	return out;
}

/**
 * Released weapon skins with their prefab, in table order (the import's
 * rule, weapon-skins.ts).
 */
export function skinPrefabs(data: ExtractedData): Map<string, string> {
	const out = new Map<string, string>();
	const kits = kitAccess(data);
	for (const entry of data.optionalTable(COSMETICS_TABLE).entries) {
		const [row] = entry.rows;
		const prefab = str(row?.GraphicsAsset);
		if (
			row &&
			prefab &&
			isWeaponSkin(row) &&
			skinRelease(
				entry.name,
				row,
				data.text(row.TID) !== undefined,
				kits.skinLocked(row, data.text(row.TID))
			).released
		) {
			out.set(entry.name, prefab);
		}
	}
	return out;
}

/** The quarter turns of a gear prefab (GEAR_TURNS), when it has some. */
const gearTurn = (prefab: string): number | undefined =>
	Object.hasOwn(GEAR_TURNS, prefab) ? GEAR_TURNS[prefab] : undefined;

/** How one found prefab is shown: still gear or an idle model, golden or not. */
interface WantedLook {
	golden: boolean;
	idle: string | undefined;
	prefab: string;
	still: boolean;
	variant: PrefabVariant | undefined;
}

/** The manifest entry of one found prefab. */
function wantedEntry(
	files: Omit<ModelFiles, "idle">,
	{ golden, idle, prefab, still, variant }: WantedLook
): WantedModel {
	const turn = still ? gearTurn(files.prefab) : undefined;
	return {
		...files,
		...(idle && !still ? { idle } : {}),
		...(still ? { look: "gear" as const } : {}),
		...(turn ? { turn } : {}),
		...(golden ? { golden: true as const } : {}),
		prefabAsset: prefab,
		...(variant ? { variant } : {}),
	};
}

/**
 * The files of every wanted prefab; fills `gear`, `cosmetics`, `characters`
 * and `unresolved`. Gear is shown still: the clips next to a weapon's rig are
 * the moves of the player who holds it, so no idle clip is copied onto it.
 * `setIdle` is the clip a model plays whatever the naming finds for its rig;
 * the prefab's animation set gives the idle only when the naming finds none.
 */
export function wantedModels(
	source: ApkSource,
	data: ExtractedData,
	manifest: ModelManifest,
	only: Set<string> | undefined
): Map<string, WantedModel> {
	const has = (path: string) => source.hasAsset(path);
	const variantOf = variantReader(source, manifest);
	const byModel = new Map<string, WantedModel>();
	/** A clip the model may play when the game files have it. */
	const usable = (clip?: string) => (clip && has(clip) ? clip : undefined);
	const want = (
		name: string,
		prefab: string,
		links: Record<string, string>,
		still: boolean,
		golden = false,
		setIdle?: string
	) => {
		if (only && !only.has(name)) {
			return;
		}
		const modelName = (stem: string) => (golden ? goldenKey(stem) : stem);
		if (byModel.has(modelName(prefabStem(prefab)))) {
			links[name] = modelName(prefabStem(prefab));
			return;
		}
		const variant = variantOf(prefab);
		const found = modelFiles(prefab, has, variant?.rig);
		if (!found) {
			manifest.unresolved.push(name);
			return;
		}
		const { idle: own, ...files } = found;
		links[name] = modelName(files.prefab);
		byModel.set(
			modelName(files.prefab),
			wantedEntry(files, {
				golden,
				idle: usable(setIdle) ?? own ?? usable(variant?.idle),
				prefab,
				still,
				variant,
			})
		);
	};
	const gear: Record<string, string> = {};
	for (const [row, prefab] of gearPrefabs(data)) {
		want(row, prefab, gear, true);
	}
	manifest.gear = gear;
	const cosmetics: Record<string, string> = {};
	for (const [skin, prefab] of skinPrefabs(data)) {
		want(skin, prefab, cosmetics, true);
		want(goldenKey(skin), prefab, cosmetics, true, true);
	}
	for (const [item, { kind, prefab }] of cosmeticModels(data)) {
		want(
			item,
			prefab,
			cosmetics,
			false,
			false,
			kind === "outfit" ? OUTFIT_IDLE : undefined
		);
	}
	manifest.cosmetics = cosmetics;
	// Characters last: a character drawn with a gear prefab (the
	// "DeliveryBriefcase" carries the healer_melee sword) shares the gear's
	// still model, and the gear keeps its look.
	for (const [character, prefab] of characterPrefabs(data)) {
		want(character, prefab, manifest.characters, false);
	}
	return byModel;
}
