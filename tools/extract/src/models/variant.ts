import type { AssetId } from "./asset-ids";
import type { GraphOutput } from "./graph";
import { PREFAB_SLOTS, type Prefab, type PrefabSlot } from "./prefab";

/**
 * A prefab variant with its ids turned into files: the rig it draws, the
 * idle clip of its animation set and, per material block, the texture graph
 * output in each slot it fills.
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
	/** Asset path of its animation set's idle clip, when it has one. */
	idle?: string;
	/** Asset path of its rig, when it names one. */
	rig?: string;
}

/**
 * Resolves a read prefab. Every slot must hold an output of a texture graph
 * its own block names, else this throws: a slot is never filled by guess.
 * The one exception is a block whose graphs have one output in all: its one
 * filled slot is that output. The game's files keep a stale id there when a
 * graph was remade (14.4.0: cos_spacewestern_body_basic_male_01_c, whose
 * diffuse slot holds an id no file has, while its block names one graph with
 * one texture).
 */
export function prefabVariant(
	prefab: Prefab,
	ids: Map<string, AssetId>,
	outputsOf: (graph: string) => GraphOutput[],
	setIdles: Map<string, string> = new Map()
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
		const filled = PREFAB_SLOTS.filter((slot) => material.slots[slot]);
		const only =
			outputs.size === 1 && filled.length === 1
				? [...outputs.values()][0]
				: undefined;
		const slots: Partial<Record<PrefabSlot, SlotOutput>> = {};
		for (const slot of filled) {
			const id = material.slots[slot] as string;
			const found = outputs.get(id) ?? (ids.has(id) ? undefined : only);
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
	const idle = prefab.animations ? setIdles.get(prefab.animations) : undefined;
	return {
		blocks,
		graphs: [...graphs],
		...(idle ? { idle } : {}),
		...(rig ? { rig } : {}),
	};
}
