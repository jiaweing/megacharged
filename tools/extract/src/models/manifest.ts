/**
 * art/models.json, written by the models step (extract-models.ts) and read by
 * the import. Kept apart so the import loads no conversion code.
 */

export const MODEL_MANIFEST = "models.json";

/** Name of every model file: content hash plus ".glb". */
export const MODEL_FILE_NAME = /^[0-9a-f]{20}\.glb$/;

/** Whether a value is the name of a model file (text, and nothing but the name). */
export const isModelFileName = (name: unknown): name is string =>
	typeof name === "string" && MODEL_FILE_NAME.test(name);

export interface ModelEntry {
	animated: boolean;
	bytes: number;
	/** File name in the art files folder: content hash plus ".glb". */
	file: string;
	/** Asset paths it was made from. */
	from: string[];
	/** Material texture slots filled from the prefab's texture graphs. */
	graphTextures: number;
	/** Size of the bounding box in the file's units. */
	size: [number, number, number];
	textures: number;
	triangles: number;
}

export interface ModelManifest {
	/** Character (characters.csv row name) to model name. */
	characters: Record<string, string>;
	/**
	 * Weapon skin, outfit and ride (cosmetics.json entry name) and a skin's
	 * golden variant (its name plus "_golden") to model name. Missing in a
	 * manifest written before skins had models.
	 */
	cosmetics?: Record<string, string>;
	createdAt: string;
	/**
	 * What went wrong, by item: a file the converter could not read, each
	 * part of a file it left out (its printed warning), a model that failed,
	 * a material whose game shader glTF cannot carry.
	 */
	failures: { error: string; item: string }[];
	gameVersion: string;
	/**
	 * Player gear (gear.csv row name of a weapon or gadget) to model name.
	 * Missing in a manifest written before gear had models.
	 */
	gear?: Record<string, string>;
	/**
	 * By prefab name (characters.csv or gear.csv GraphicsAsset without
	 * "sc3d/pf_"); a golden variant by its prefab name plus "_golden".
	 */
	models: Record<string, ModelEntry>;
	tools: Record<string, string>;
	/** Characters and gear rows whose prefab has no rig file that the naming finds. */
	unresolved: string[];
}
