import type { ApkSource } from "../apk-source";
import { CHARACTERS } from "../import/characters";
import { type ExtractedData, str } from "../import/load";
import { ASSET_LIST, idKind, readAssetIds } from "./asset-ids";
import { type GraphOutput, readGraph } from "./graph";
import type { ModelManifest } from "./manifest";
import { readPrefab } from "./prefab";
import { type ModelFiles, modelFiles } from "./resolve";
import { type PrefabVariant, prefabVariant } from "./variant";

/**
 * Which models the models step makes: one per monster and boss prefab of
 * characters.csv, with the rig and texture slots the prefab names.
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

/** The files of every wanted prefab; fills `characters` and `unresolved`. */
export function wantedModels(
	source: ApkSource,
	data: ExtractedData,
	manifest: ModelManifest,
	only: Set<string> | undefined
): Map<string, WantedModel> {
	const has = (path: string) => source.hasAsset(path);
	const variantOf = variantReader(source, manifest);
	const byModel = new Map<string, WantedModel>();
	for (const [character, prefab] of creaturePrefabs(data)) {
		if (only && !only.has(character)) {
			continue;
		}
		const variant = variantOf(prefab);
		const files = modelFiles(prefab, has, variant?.rig);
		if (!files) {
			manifest.unresolved.push(character);
			continue;
		}
		manifest.characters[character] = files.prefab;
		byModel.set(files.prefab, {
			...files,
			prefabAsset: prefab,
			...(variant ? { variant } : {}),
		});
	}
	return byModel;
}
