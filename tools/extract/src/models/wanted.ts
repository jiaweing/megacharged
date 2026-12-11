import type { ApkSource } from "../apk-source";
import { CHARACTERS } from "../import/characters";
import { GEAR } from "../import/creatures";
import { playerGearKind } from "../import/gear";
import { type ExtractedData, str } from "../import/load";
import { ASSET_LIST, idKind, readAssetIds } from "./asset-ids";
import { type GraphOutput, readGraph } from "./graph";
import type { ModelManifest } from "./manifest";
import { readPrefab } from "./prefab";
import { type ModelFiles, modelFiles, prefabStem } from "./resolve";
import { type PrefabVariant, prefabVariant } from "./variant";

/**
 * Which models the models step makes: one per monster and boss prefab of
 * characters.csv and per player gear prefab of gear.csv, with the rig and
 * texture slots the prefab names.
 */

export const PREFAB_EXT = ".scene_bin";

/** A prefab's files with its variant (rig and texture slots), when it reads. */
export interface WantedModel extends ModelFiles {
	/** characters.csv GraphicsAsset ("sc3d/pf_<prefab>"). */
	prefabAsset: string;
	variant?: PrefabVariant;
}

/** characters.csv types that become monster and boss records. */
const CREATURE_TYPES = new Set(["Boss", "Normal", "Strong"]);

/** Monster and boss characters with their prefab, in table order. */
function creaturePrefabs(data: ExtractedData): Map<string, string> {
	const out = new Map<string, string>();
	for (const entry of data.table(CHARACTERS).entries) {
		const [row] = entry.rows;
		const type = str(row?.CharacterType);
		const asset = str(row?.GraphicsAsset);
		if (type && asset && CREATURE_TYPES.has(type)) {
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
	const ids = readAssetIds(source.readAsset(ASSET_LIST));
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
			return prefabVariant(readPrefab(bytes, kindOf), ids, outputsOf);
		} catch (error) {
			manifest.failures.push(failure(`prefab ${graphicsAsset}`, error));
		}
	};
}

/**
 * Player gear (weapons, gadgets, passives, upgrade cores) with its prefab, in
 * table order.
 */
function gearPrefabs(data: ExtractedData): Map<string, string> {
	const out = new Map<string, string>();
	for (const entry of data.table(GEAR).entries) {
		const [row] = entry.rows;
		const asset = str(row?.GraphicsAsset);
		if (row && asset && playerGearKind(row)) {
			out.set(entry.name, asset);
		}
	}
	return out;
}

/**
 * The files of every wanted prefab; fills `characters`, `gear` and
 * `unresolved`. Gear is shown still: the clips next to a weapon's rig are
 * the moves of the player who holds it, so no idle clip is copied onto it.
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
	const want = (
		name: string,
		prefab: string,
		links: Record<string, string>,
		still: boolean
	) => {
		if (only && !only.has(name)) {
			return;
		}
		if (byModel.has(prefabStem(prefab))) {
			links[name] = prefabStem(prefab);
			return;
		}
		const variant = variantOf(prefab);
		const found = modelFiles(prefab, has, variant?.rig);
		if (!found) {
			manifest.unresolved.push(name);
			return;
		}
		const { idle, ...files } = found;
		links[name] = files.prefab;
		byModel.set(files.prefab, {
			...files,
			...(idle && !still ? { idle } : {}),
			prefabAsset: prefab,
			...(variant ? { variant } : {}),
		});
	};
	for (const [character, prefab] of creaturePrefabs(data)) {
		want(character, prefab, manifest.characters, false);
	}
	const gear: Record<string, string> = {};
	for (const [row, prefab] of gearPrefabs(data)) {
		want(row, prefab, gear, true);
	}
	manifest.gear = gear;
	return byModel;
}
