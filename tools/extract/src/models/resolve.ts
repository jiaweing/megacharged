/**
 * Finds the 3D files of a character in the APK's sc3d folder.
 *
 * characters.csv names a prefab (`GraphicsAsset`, for example
 * "sc3d/pf_dragonling_bossmage_hard"). Prefabs are binary scenes that point
 * at their files by hash, so the rig is found by the game's file naming:
 * `<model>_rig_highres.glb` or `<model>_rig.glb`, where `<model>` is the
 * prefab name without "pf_", or a shorter run of its words (the "_hard" and
 * "_base" prefabs of one boss share the base rig, "dragonling_vinemortar_hard"
 * uses "vinemortar_rig"). Idle clips are `<model>_idle_a.glb` or
 * `<model>_idle.glb` next to the rig.
 */

const SC3D = "sc3d/";
const PREFAB_PREFIX = "pf_";
const RIG_SUFFIXES = ["_rig_highres.glb", "_rig.glb"] as const;
const IDLE_SUFFIXES = ["_idle_a.glb", "_idle.glb", "_idle_b.glb"] as const;
const BOSS_WORD = /^boss(?=[a-z]{3,})/;
const WORLD_WORDS = ["beetle", "dragonling", "cat", "mechaflora"] as const;

/** Words that never name a model on their own. */
const GENERIC_WORDS = new Set([
	"base",
	"beetle",
	"boss",
	"cat",
	"chaos",
	"dg",
	"dragonling",
	"elite",
	"giant",
	"guardian",
	"hard",
	"moco",
	"open",
	"portal",
	"spirit",
	"tiny",
]);

export interface ModelFiles {
	/** Asset path of the prefab's texture graph, when there is one. */
	graph?: string;
	/** Asset path of the idle clip, when there is one. */
	idle?: string;
	/** Model name the files were found under (the rig without its suffix). */
	model: string;
	/** Prefab name without "pf_"; one web model per prefab. */
	prefab: string;
	/** Asset path of the rig (mesh, skin and materials). */
	rig: string;
}

/** "bosssmeltmaster" also reads as "boss" + "smeltmaster". */
function wordVariants(words: string[]): string[][] {
	const index = words.findIndex((word) => BOSS_WORD.test(word));
	if (index < 0) {
		return [words];
	}
	const split = [
		...words.slice(0, index),
		"boss",
		(words[index] as string).slice("boss".length),
		...words.slice(index + 1),
	];
	return [words, split];
}

/** Candidate model names, most specific first. */
export function modelCandidates(graphicsAsset: string): string[] {
	const name = graphicsAsset.split("/").at(-1) ?? "";
	const stem = name.startsWith(PREFAB_PREFIX)
		? name.slice(PREFAB_PREFIX.length)
		: name;
	const seen = new Set<string>();
	const out: string[] = [];
	for (const words of wordVariants(stem.split("_").filter(Boolean))) {
		const { length: count } = words;
		for (let length = count; length >= 1; length -= 1) {
			for (let start = 0; start + length <= count; start += 1) {
				const run = words.slice(start, start + length);
				if (run.every((word) => GENERIC_WORDS.has(word))) {
					continue;
				}
				const candidate = run.join("_");
				if (!seen.has(candidate)) {
					seen.add(candidate);
					out.push(candidate);
				}
			}
		}
	}
	return out;
}

/** The rig and idle clip of a prefab, or undefined when no rig is found. */
export function modelFiles(
	graphicsAsset: string,
	hasAsset: (path: string) => boolean,
	graphs?: Map<string, string>
): ModelFiles | undefined {
	const candidates = modelCandidates(graphicsAsset);
	// Some prefabs leave out the world word the rig carries ("pf_prisongate",
	// "beetle_prisongate_rig").
	const withWorld = candidates.flatMap((model) =>
		WORLD_WORDS.map((world) => `${world}_${model}`)
	);
	for (const model of [...candidates, ...withWorld]) {
		const rig = RIG_SUFFIXES.map((suffix) => `${SC3D}${model}${suffix}`).find(
			hasAsset
		);
		if (rig) {
			const idle = IDLE_SUFFIXES.map(
				(suffix) => `${SC3D}${model}${suffix}`
			).find(hasAsset);
			return {
				graph: graphs ? graphFor(prefabStem(graphicsAsset), graphs) : undefined,
				idle,
				model,
				prefab: prefabStem(graphicsAsset),
				rig,
			};
		}
	}
}

/** "sc3d/pf_dragonling_bossmage_hard" to "dragonling_bossmage_hard". */
export const prefabStem = (graphicsAsset: string): string => {
	const name = graphicsAsset.split("/").at(-1) ?? graphicsAsset;
	return name.startsWith(PREFAB_PREFIX)
		? name.slice(PREFAB_PREFIX.length)
		: name;
};

/** The prefab's graph, else that of a shorter name ("base_tiny" uses "base"). */
function graphFor(
	stem: string,
	graphs: Map<string, string>
): string | undefined {
	const words = stem.split("_");
	const { length: count } = words;
	for (let length = count; length >= 2; length -= 1) {
		const graph = graphs.get(`tg_${words.slice(0, length).join("_")}`);
		if (graph) {
			return graph;
		}
	}
}

const GRAPH_DIR = "target_texture_graph/";
const GRAPH_EXT = ".tgbin";

/**
 * Texture graphs by file name without extension ("tg_<prefab>"). A prefab's
 * graph holds its finished textures: the rig's own base colour is a grey
 * shading map that the game tints per variant, and the graph carries the
 * tinted result (see graph.ts).
 */
export function textureGraphs(paths: string[]): Map<string, string> {
	const out = new Map<string, string>();
	for (const path of paths) {
		if (path.startsWith(GRAPH_DIR) && path.endsWith(GRAPH_EXT)) {
			out.set(path.split("/").at(-1)?.slice(0, -GRAPH_EXT.length) ?? "", path);
		}
	}
	return out;
}

/** Asset path of a material texture reference ("sc3d/x.sctx#repeat"). */
export const textureAsset = (reference: string): string =>
	reference.split("#")[0] ?? reference;
