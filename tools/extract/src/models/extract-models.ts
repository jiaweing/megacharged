import { createHash } from "node:crypto";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import type { ApkSource } from "../apk-source";

import { ART_DIR, ART_FILES_DIR } from "../art/art-files";
import { astcencVersion } from "../art/astc";
import type { ExtractedData } from "../import/load";
import { convertModel, TEXTURE_SIZE } from "./convert";
import {
	type DecoderTool,
	decodeFiles,
	decodeProblems,
	decoderVersion,
} from "./decoder";
import { MODEL_MANIFEST, type ModelManifest } from "./manifest";
import {
	graphTextureReader,
	overridesOf,
	pngTextures,
	textureReader,
} from "./textures";
import { failure, PREFAB_EXT, type WantedModel, wantedModels } from "./wanted";

/**
 * Converts the 3D models of the game's monsters, bosses, player weapons
 * and gadgets and weapon skins (with their golden copies) into web models
 * in `<data>/art/files` (next to the pictures, named by content hash) and
 * writes `<data>/art/models.json`. Only the converted files are kept; the
 * game's own files stay in temporary folders that are removed at the end.
 */

const HASH_LENGTH = 20;

const storeModel = (dir: string, bytes: Uint8Array): string => {
	const name = `${createHash("sha256").update(bytes).digest("hex").slice(0, HASH_LENGTH)}.glb`;
	const path = join(dir, name);
	if (!existsSync(path)) {
		mkdirSync(dir, { recursive: true });
		writeFileSync(path, bytes);
	}
	return name;
};

/**
 * Writes the rigs and clips to `work` and decodes them in one batch. Returns
 * a reader of the decoded glb of an asset path.
 */
function decodeAll(
	source: ApkSource,
	decoder: DecoderTool,
	byModel: Map<string, WantedModel>,
	work: string,
	manifest: ModelManifest,
	log: (line: string) => void
): (asset: string) => Uint8Array | undefined {
	const rawDir = join(work, "raw");
	const plainDir = join(work, "plain");
	mkdirSync(rawDir);
	const assets = new Set(
		[...byModel.values()].flatMap((files) =>
			files.idle ? [files.rig, files.idle] : [files.rig]
		)
	);
	for (const asset of assets) {
		writeFileSync(join(rawDir, basename(asset)), source.readAsset(asset));
	}
	const decoded = decodeFiles(
		decoder,
		[...assets].map((asset) => join(rawDir, basename(asset))),
		plainDir
	);
	const problems = decodeProblems(decoded);
	manifest.failures.push(...problems);
	log(
		`${decoded.results.filter((r) => r.ok).length} of ${decoded.results.length} files decoded, ${problems.length} decode problems`
	);
	return (asset) => {
		const path = join(plainDir, basename(asset));
		return existsSync(path) ? new Uint8Array(readFileSync(path)) : undefined;
	};
}

const countOf = (links: Record<string, string> | undefined): number =>
	Object.keys(links ?? {}).length;

export async function extractModels(
	source: ApkSource,
	data: ExtractedData,
	astcenc: string,
	decoder: DecoderTool,
	log: (line: string) => void,
	only?: Set<string>
): Promise<ModelManifest> {
	const out = join(data.dir, ART_DIR);
	const filesDir = join(out, ART_FILES_DIR);
	mkdirSync(filesDir, { recursive: true });
	const manifest: ModelManifest = {
		characters: {},
		cosmetics: {},
		createdAt: new Date().toISOString(),
		failures: [],
		gameVersion: data.manifest.gameVersion,
		gear: {},
		models: {},
		tools: {
			astcenc: astcencVersion(astcenc),
			decoder: `Supercell-Flat-Converter ${decoderVersion(decoder)}`,
			gltfTransform: "4",
			textureSize: String(TEXTURE_SIZE),
		},
		unresolved: [],
	};
	const byModel = wantedModels(source, data, manifest, only);
	log(
		`${countOf(manifest.characters)} characters, ${countOf(manifest.gear)} gear and ${countOf(manifest.cosmetics)} skins on ${byModel.size} models, ${manifest.unresolved.length} without a rig`
	);

	const work = mkdtempSync(join(tmpdir(), "mocodb-models-"));
	try {
		const plain = decodeAll(source, decoder, byModel, work, manifest, log);
		const readTexture = textureReader(
			source,
			astcenc,
			await pngTextures(source)
		);
		const decodeGraphTexture = graphTextureReader(astcenc);
		for (const [model, files] of byModel) {
			const rig = plain(files.rig);
			if (!rig) {
				continue;
			}
			try {
				// biome-ignore lint/performance/noAwaitInLoops: one model at a time bounds memory
				const converted = await convertModel({
					golden: files.golden,
					idle: files.idle ? plain(files.idle) : undefined,
					look: files.look,
					overrides: overridesOf(files.variant, decodeGraphTexture),
					readTexture,
					rig,
					turn: files.turn,
				});
				manifest.models[model] = {
					animated: converted.animated,
					bytes: converted.bytes.length,
					file: storeModel(filesDir, converted.bytes),
					from: [
						`${files.prefabAsset}${PREFAB_EXT}`,
						files.rig,
						...(files.idle ? [files.idle] : []),
						...(files.variant?.graphs ?? []),
					],
					graphTextures: converted.graphTextures,
					size: converted.size,
					textures: converted.textures,
					triangles: converted.triangles,
				};
				manifest.failures.push(
					...converted.notCarried.map((why) => failure(`model ${model}`, why))
				);
			} catch (error) {
				manifest.failures.push(failure(`model ${model}`, error));
			}
		}
	} finally {
		rmSync(work, { force: true, recursive: true });
	}
	const lists = [manifest.characters, manifest.gear, manifest.cosmetics];
	for (const links of lists.filter((list) => list !== undefined)) {
		for (const [name, model] of Object.entries(links)) {
			if (!manifest.models[model]) {
				delete links[name];
			}
		}
	}
	log(`${Object.keys(manifest.models).length} models written`);
	writeFileSync(join(out, MODEL_MANIFEST), JSON.stringify(manifest, null, 1));
	return manifest;
}
