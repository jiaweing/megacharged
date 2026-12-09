import type { AssetId } from "./asset-ids";
import type { GraphOutput } from "./graph";
import { PREFAB_SLOTS, type Prefab, type PrefabSlot } from "./prefab";

/**
 * A prefab variant with its ids turned into files: the rig it draws and,
 * per material block, the texture graph output in each slot it fills.
 */

export interface SlotOutput {
	/** Asset path of the texture graph. */
	graph: string;
	output: GraphOutput;
}

export interface VariantBlock {
	names: string[];
	slots: Partial<Record<PrefabSlot, SlotOutput>>;
}

export interface PrefabVariant {
	blocks: VariantBlock[];
	/** Asset paths of the texture graphs it uses. */
	graphs: string[];
	/** Asset path of its rig, when it names one. */
	rig?: string;
}

/**
 * Resolves a read prefab. Every slot must hold an output of a texture graph
 * its own block names, else this throws: a slot is never filled by guess.
 */
export function prefabVariant(
	prefab: Prefab,
	ids: Map<string, AssetId>,
	outputsOf: (graph: string) => GraphOutput[]
): PrefabVariant {
	const graphs = new Set<string>();
	const blocks = prefab.materials.map((material) => {
		const outputs = new Map<string, SlotOutput>();
		for (const id of material.graphs) {
			const graph = ids.get(id)?.path as string;
			graphs.add(graph);
			for (const output of outputsOf(graph)) {
				outputs.set(output.id, { graph, output });
			}
		}
		const slots: Partial<Record<PrefabSlot, SlotOutput>> = {};
		for (const slot of PREFAB_SLOTS) {
			const id = material.slots[slot];
			if (!id) {
				continue;
			}
			const found = outputs.get(id);
			if (!found) {
				throw new Error(
					`${material.names.join(", ")}: ${slot} holds ${id}, not an output of the block's texture graphs`
				);
			}
			slots[slot] = found;
		}
		return { names: material.names, slots };
	});
	const rig = prefab.rig ? ids.get(prefab.rig)?.path : undefined;
	return { blocks, graphs: [...graphs], ...(rig ? { rig } : {}) };
}
