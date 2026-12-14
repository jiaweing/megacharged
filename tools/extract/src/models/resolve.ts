/**
 * Finds the 3D files of a character in the APK's sc3d folder.
 *
 * characters.csv names a prefab (`GraphicsAsset`, for example
 * "sc3d/pf_dragonling_bossmage_hard"). The prefab names its rig by id
 * (prefab.ts, variant.ts); its high resolution form `<rig>_highres.glb` is
 * taken when the APK has one. Only when the prefab names no rig is the rig
 * found by the game's file naming: `<model>_rig_highres.glb` or
 * `<model>_rig.glb`, where `<model>` is the prefab name without "pf_", or a
 * shorter run of its words (the "_hard" and "_base" prefabs of one boss share
 * the base rig, "dragonling_vinemortar_hard" uses "vinemortar_rig"). Idle
 * clips are `<model>_idle_a.glb` or `<model>_idle.glb` next to the rig,
 * else next to the rig the naming finds (a variant rig such as
 * "beetle_spiritboss_chaos_rig" plays the clips of "dragonling_spiritboss"),
 * else under the model the rig was built from (baseIdle, SHARED_CLIPS).
 */

const SC3D = "sc3d/";
const PREFAB_PREFIX = "pf_";
const RIG_SUFFIXES = ["_rig_highres.glb", "_rig.glb"] as const;
const IDLE_SUFFIXES = [
	"_idle_a.glb",
	"_idle.glb",
	"_idle_b.glb",
	"_idle_01.glb",
] as const;
const GLB_END = /\.glb$/;
const RIG_END = /(_rig)?(_highres)?\.glb$/;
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
	"geo",
	"giant",
	"guardian",
	"hard",
	"moco",
	"npc",
	"open",
	"portal",
	"spirit",
	"tiny",
]);
const NUMBER = /^\d+$/;

/** A generic word, or a number ("civilian_01" to "civilian_04" share one idle). */
const isGeneric = (word: string): boolean =>
	GENERIC_WORDS.has(word) || NUMBER.test(word);

/**
 * Rigs that play the clips of another model whose name the naming cannot
 * find: the game gives these rigs no clips of their own and animates them
 * with the clips of the model they were built from.
 */
const SHARED_CLIPS: Readonly<Record<string, string>> = {
	cat_bosscrimelord: "cat_bosscrimelord_melee",
	dragonling_spirit_tikku: "dragonling_spirit",
	spirit_soldier_pitchfork: "dragonling_spiritsoldier",
	teleport_blue: "teleport",
	teleport_red: "teleport",
	w00_car_big01: "w00_cars",
};

export interface ModelFiles {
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
				if (run.every(isGeneric)) {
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

const idleOf = (
	model: string,
	hasAsset: (path: string) => boolean
): string | undefined =>
	IDLE_SUFFIXES.map((suffix) => `${SC3D}${model}${suffix}`).find(hasAsset);

/** The rig the naming finds, with its model name. */
function namedRig(
	graphicsAsset: string,
	hasAsset: (path: string) => boolean
): { model: string; rig: string } | undefined {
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
			return { model, rig };
		}
	}
}

/**
 * A name with each of its underscores kept or dropped, as written first:
 * the clips of "npc_support_cat_prison" are named "supportcat_prison".
 */
function joinings(name: string): string[] {
	let out = [""];
	for (const [index, word] of name.split("_").entries()) {
		out =
			index === 0
				? [word]
				: out.flatMap((head) => [`${head}_${word}`, `${head}${word}`]);
	}
	return out;
}

/**
 * The idle clip of the base model a variant rig shares its skeleton with:
 * "dragonling_dungeonbossmelee_chaos_rig" has no clips of its own and plays
 * "dragonling_dungeonbossmelee_idle_a", "civilian_02_rig" plays
 * "civilian_idle_01", "npc_field_researcher_rig" plays
 * "field_researcher_idle_a". Only generic words ("chaos", "hard", "npc",
 * numbers) are dropped, so a clip of some other monster is never taken.
 */
function baseIdle(
	model: string,
	hasAsset: (path: string) => boolean
): string | undefined {
	const named = model.split("_").filter((word) => !isGeneric(word));
	for (const candidate of modelCandidates(model)) {
		const words = candidate.split("_");
		if (!named.every((word) => words.includes(word))) {
			continue;
		}
		for (const name of joinings(candidate)) {
			const idle = idleOf(name, hasAsset);
			if (idle) {
				return idle;
			}
		}
	}
}

/** The idle clip of the model a rig shares its clips with (SHARED_CLIPS). */
const sharedIdle = (
	model: string,
	hasAsset: (path: string) => boolean
): string | undefined =>
	Object.hasOwn(SHARED_CLIPS, model)
		? idleOf(SHARED_CLIPS[model] as string, hasAsset)
		: undefined;

/** "sc3d/x_rig.glb" to its high resolution form when the APK has it. */
function highRes(rig: string, hasAsset: (path: string) => boolean): string {
	const high = rig.replace(GLB_END, "_highres.glb");
	return high !== rig && hasAsset(high) ? high : rig;
}

/** "sc3d/x_rig_highres.glb" to "x". */
const rigModel = (rig: string): string =>
	(rig.split("/").at(-1) ?? rig).replace(RIG_END, "");

/**
 * The rig and idle clip of a prefab, or undefined when no rig is found.
 * `prefabRig` is the asset path of the rig the prefab names, when it names
 * one.
 */
export function modelFiles(
	graphicsAsset: string,
	hasAsset: (path: string) => boolean,
	prefabRig?: string
): ModelFiles | undefined {
	const named = namedRig(graphicsAsset, hasAsset);
	const rig =
		prefabRig && hasAsset(prefabRig)
			? highRes(prefabRig, hasAsset)
			: named?.rig;
	if (!rig) {
		return;
	}
	const model = prefabRig ? rigModel(rig) : (named?.model as string);
	return {
		idle:
			idleOf(model, hasAsset) ??
			(named ? idleOf(named.model, hasAsset) : undefined) ??
			baseIdle(model, hasAsset) ??
			sharedIdle(model, hasAsset),
		model,
		prefab: prefabStem(graphicsAsset),
		rig,
	};
}

/** "sc3d/pf_dragonling_bossmage_hard" to "dragonling_bossmage_hard". */
export const prefabStem = (graphicsAsset: string): string => {
	const name = graphicsAsset.split("/").at(-1) ?? graphicsAsset;
	return name.startsWith(PREFAB_PREFIX)
		? name.slice(PREFAB_PREFIX.length)
		: name;
};

/** Asset path of a material texture reference ("sc3d/x.sctx#repeat"). */
export const textureAsset = (reference: string): string =>
	reference.split("#")[0] ?? reference;
