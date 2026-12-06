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
import sharp from "sharp";
import type { ApkSource } from "../apk-source";

import { astcencVersion } from "../art/astc";
import { ART_DIR, ART_FILES_DIR } from "../art/extract-art";
import type { RgbaImage } from "../art/image";
import type { ScTexture } from "../art/sc2";
import { decodeScTexture } from "../art/texture";
import { CHARACTERS } from "../import/characters";
import { type ExtractedData, str } from "../import/load";
import { convertModel, TEXTURE_SIZE } from "./convert";
import { type DecoderTool, decodeFiles, decoderVersion } from "./decoder";
import { graphTextures } from "./graph";
import { type ModelFiles, modelFiles, textureGraphs } from "./resolve";

/**
 * Converts the 3D models of the game's monsters and bosses into web models
 * in `<data>/art/files` (next to the pictures, named by content hash) and
 * writes `<data>/art/models.json`. Only the converted files are kept; the
 * game's own files stay in temporary folders that are removed at the end.
 */

/** characters.csv types that become monster and boss records. */
const CREATURE_TYPES = new Set(["Boss", "Normal", "Strong"]);
const HASH_LENGTH = 20;
export const MODEL_MANIFEST = "models.json";

export interface ModelEntry {
	animated: boolean;
	bytes: number;
	/** File name in the art files folder: content hash plus ".glb". */
	file: string;
	/** Asset paths it was made from. */
	from: string[];
	/** Rig textures replaced by the finished ones of the texture graph. */
	graphTextures: number;
	/** Size of the bounding box in the file's units. */
	size: [number, number, number];
	textures: number;
	triangles: number;
}

/** art/models.json: what the import needs to link models to records. */
export interface ModelManifest {
	/** Character (characters.csv row name) to model name. */
	characters: Record<string, string>;
	createdAt: string;
	failures: { error: string; item: string }[];
	gameVersion: string;
	/** By prefab name (characters.csv GraphicsAsset without "sc3d/pf_"). */
	models: Record<string, ModelEntry>;
	tools: Record<string, string>;
	/** Characters whose prefab has no rig file that the naming finds. */
	unresolved: string[];
}

const storeModel = (dir: string, bytes: Uint8Array): string => {
	const name = `${createHash("sha256").update(bytes).digest("hex").slice(0, HASH_LENGTH)}.glb`;
	const path = join(dir, name);
	if (!existsSync(path)) {
		mkdirSync(dir, { recursive: true });
		writeFileSync(path, bytes);
	}
	return name;
};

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

const failure = (item: string, error: unknown) => ({
	error: error instanceof Error ? error.message : String(error),
	item,
});

/** The files of every wanted prefab; fills `characters` and `unresolved`. */
function wantedModels(
	source: ApkSource,
	data: ExtractedData,
	manifest: ModelManifest,
	only: Set<string> | undefined
): Map<string, ModelFiles> {
	const has = (path: string) => source.hasAsset(path);
	const graphs = textureGraphs(source.assetPaths());
	const byModel = new Map<string, ModelFiles>();
	for (const [character, prefab] of creaturePrefabs(data)) {
		if (only && !only.has(character)) {
			continue;
		}
		const files = modelFiles(prefab, has, graphs);
		if (!files) {
			manifest.unresolved.push(character);
			continue;
		}
		manifest.characters[character] = files.prefab;
		byModel.set(files.prefab, files);
	}
	return byModel;
}

/**
 * Writes the rigs and clips to `work` and decodes them in one batch. Returns
 * a reader of the decoded glb of an asset path.
 */
function decodeAll(
	source: ApkSource,
	decoder: DecoderTool,
	byModel: Map<string, ModelFiles>,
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
	for (const result of decoded.filter((r) => !r.ok)) {
		manifest.failures.push(
			failure(`decode ${result.file}`, result.error ?? "failed")
		);
	}
	log(
		`${decoded.filter((r) => r.ok).length} of ${decoded.length} files decoded`
	);
	return (asset) => {
		const path = join(plainDir, basename(asset));
		return existsSync(path) ? new Uint8Array(readFileSync(path)) : undefined;
	};
}

/** The few textures the APK ships as PNG, decoded. */
async function pngTextures(source: ApkSource): Promise<Map<string, RgbaImage>> {
	const paths = source
		.assetPaths()
		.filter((asset) => asset.startsWith("sc3d/") && asset.endsWith(".png"));
	const decoded = await Promise.all(
		paths.map(async (asset) => {
			const { data: pixels, info } = await sharp(source.readAsset(asset))
				.ensureAlpha()
				.raw()
				.toBuffer({ resolveWithObject: true });
			const image: RgbaImage = {
				data: new Uint8Array(pixels),
				height: info.height,
				width: info.width,
			};
			return [asset, image] as const;
		})
	);
	return new Map(decoded);
}

function textureReader(
	source: ApkSource,
	astcenc: string,
	pngs: Map<string, RgbaImage>
): (asset: string) => RgbaImage {
	return (asset) => {
		const png = pngs.get(asset) ?? pngs.get(`sc3d/${basename(asset)}`);
		if (png) {
			return png;
		}
		// Some materials name the artist's source PNG; the game ships it as .sctx.
		const sctx = asset.endsWith(".png")
			? `sc3d/${basename(asset).slice(0, -".png".length)}.sctx`
			: asset;
		return decodeScTexture(
			{ external: sctx } as ScTexture,
			(name) => source.readAsset(name),
			astcenc
		);
	};
}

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
		createdAt: new Date().toISOString(),
		failures: [],
		gameVersion: data.manifest.gameVersion,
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
		`${Object.keys(manifest.characters).length} characters on ${byModel.size} models, ${manifest.unresolved.length} without a rig`
	);

	const work = mkdtempSync(join(tmpdir(), "mocodb-models-"));
	try {
		const plain = decodeAll(source, decoder, byModel, work, manifest, log);
		const readTexture = textureReader(
			source,
			astcenc,
			await pngTextures(source)
		);
		const graphPictures = (asset: string): RgbaImage[] =>
			graphTextures(source.readAsset(asset)).map((bytes) =>
				decodeScTexture(
					{ external: "graph.sctx" } as ScTexture,
					() => bytes,
					astcenc
				)
			);
		for (const [model, files] of byModel) {
			const rig = plain(files.rig);
			if (!rig) {
				continue;
			}
			try {
				// biome-ignore lint/performance/noAwaitInLoops: one model at a time bounds memory
				const converted = await convertModel({
					graph: files.graph ? graphPictures(files.graph) : undefined,
					idle: files.idle ? plain(files.idle) : undefined,
					readTexture,
					rig,
				});
				manifest.models[model] = {
					animated: converted.animated,
					bytes: converted.bytes.length,
					file: storeModel(filesDir, converted.bytes),
					from: [files.rig, files.idle, files.graph].filter(
						(asset): asset is string => Boolean(asset)
					),
					graphTextures: converted.graphTextures,
					size: converted.size,
					textures: converted.textures,
					triangles: converted.triangles,
				};
			} catch (error) {
				manifest.failures.push(failure(`model ${model}`, error));
			}
		}
	} finally {
		rmSync(work, { force: true, recursive: true });
	}
	for (const [character, model] of Object.entries(manifest.characters)) {
		if (!manifest.models[model]) {
			delete manifest.characters[character];
		}
	}
	log(`${Object.keys(manifest.models).length} models written`);
	writeFileSync(join(out, MODEL_MANIFEST), JSON.stringify(manifest, null, 1));
	return manifest;
}
