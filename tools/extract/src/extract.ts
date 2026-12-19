import { createHash } from "node:crypto";
import { createReadStream, mkdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import type { SignerCertificate } from "./apk-signature";
import { type ApkFile, type ApkSource, openApkSource } from "./apk-source";
import { verifyApkSignature } from "./apk-verify";
import { COSMETICS_TABLE, readCosmetics } from "./cosmetics";
import { parseLocalization, parseTable } from "./csv";
import { parseMapBin } from "./map-bin";
import { renderMapLayout, TILE_PIXELS } from "./map-render";
import { zonePlacements } from "./map-zones";
import { ASSET_LIST } from "./models/asset-ids";
import { unpackScFile } from "./sc-file";

const TABLE_DIRS = ["csv_logic/", "csv_client/", "csv_meta1/"];
const LOCALIZATION_DIR = "localization/";
const WORLDS_DIR = "worlds/";
const SCENE_DIR = "server_scene/";
const EVENTS_DIR = "debug_chronos_events/";
const MAP_EXTENSION = ".map_bin";
const ENGLISH_FILE = "texts.csv";

export interface ApkReport {
	/** Certificates of the signers whose signature over this file verified. */
	certificates: SignerCertificate[];
	label: string;
	sha256: string;
	/** Why the file is not validly signed; absent when every signer verified. */
	signatureProblems?: string[];
	size: number;
}

/** What the manifest says of the game file. */
export interface InputReport {
	file: string;
	sha256: string;
	size: number;
}

export interface ExtractManifest {
	apks: ApkReport[];
	contentSha: string;
	contentVersion: string;
	events: string[];
	extractedAt: string;
	failures: { file: string; error: string }[];
	/** App version, from the first three parts of the content fingerprint version. */
	gameVersion: string;
	input: InputReport;
	languages: string[];
	maps: string[];
	mapTilePixels: number;
	tables: string[];
	worlds: string[];
}

export const sha256File = async (path: string): Promise<string> => {
	const hash = createHash("sha256");
	for await (const chunk of createReadStream(path)) {
		hash.update(chunk as Buffer);
	}
	return hash.digest("hex");
};

/** Name, SHA-256 and size of a game file; a folder of APKs has no hash. */
export async function inputReport(path: string): Promise<InputReport> {
	const stats = statSync(path);
	const folder = stats.isDirectory();
	return {
		file: basename(path),
		sha256: folder ? "" : await sha256File(path),
		size: folder ? 0 : stats.size,
	};
}

/**
 * One opened APK: its hash, its size and the signers whose v2 or v3
 * signature over its bytes verified (apk-verify.ts).
 */
export async function reportApk({ label, zip }: ApkFile): Promise<ApkReport> {
	const { certificates, problems } = await verifyApkSignature(zip);
	return {
		certificates,
		label,
		sha256: await sha256File(zip.path),
		...(problems.length > 0 ? { signatureProblems: problems } : {}),
		size: statSync(zip.path).size,
	};
}

const writeJson = (path: string, value: unknown): void => {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, JSON.stringify(value));
};

const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);
const stem = (path: string, extension: string): string =>
	basename(path).slice(0, -extension.length);

export interface Context {
	manifest: ExtractManifest;
	out: string;
	source: ApkSource;
}

function extractTables({ source, out, manifest }: Context): void {
	for (const path of source.assetPaths()) {
		if (
			!(TABLE_DIRS.some((dir) => path.startsWith(dir)) && path.endsWith(".csv"))
		) {
			continue;
		}
		const name = `${dirname(path)}/${stem(path, ".csv")}`;
		writeJson(
			join(out, "tables", `${name}.json`),
			parseTable(text(unpackScFile(source.readAsset(path))))
		);
		manifest.tables.push(name);
	}
}

/**
 * tables/cosmetics.json from the asset list (cosmetics.ts). A release
 * without the asset list, or whose list does not read, is extracted
 * without it and the failure is listed.
 */
export function extractCosmetics({ source, out, manifest }: Context): void {
	try {
		writeJson(
			join(out, "tables", `${COSMETICS_TABLE}.json`),
			readCosmetics(source.readAsset(ASSET_LIST))
		);
		manifest.tables.push(COSMETICS_TABLE);
	} catch (error) {
		manifest.failures.push({
			error: (error as Error).message,
			file: ASSET_LIST,
		});
	}
}

function extractLocalization({ source, out, manifest }: Context): void {
	for (const path of source.assetPaths()) {
		if (!(path.startsWith(LOCALIZATION_DIR) && path.endsWith(".csv"))) {
			continue;
		}
		const file = basename(path);
		const language = file === ENGLISH_FILE ? "en" : stem(path, ".csv");
		const texts = parseLocalization(text(unpackScFile(source.readAsset(path))));
		if (texts.size === 0) {
			continue;
		}
		writeJson(
			join(out, "localization", `${language}.json`),
			Object.fromEntries(texts)
		);
		manifest.languages.push(language);
	}
}

function copyJsonDir(
	{ source, out }: Context,
	dir: string,
	target: string
): string[] {
	const names: string[] = [];
	for (const path of source.assetPaths()) {
		if (!(path.startsWith(dir) && path.endsWith(".json"))) {
			continue;
		}
		const name = stem(path, ".json");
		writeJson(
			join(out, target, `${name}.json`),
			JSON.parse(text(source.readAsset(path)))
		);
		names.push(name);
	}
	return names;
}

function extractMaps({ source, out, manifest }: Context): void {
	for (const path of source.assetPaths()) {
		if (!(path.startsWith(SCENE_DIR) && path.endsWith(MAP_EXTENSION))) {
			continue;
		}
		const name = stem(path, MAP_EXTENSION);
		try {
			const map = parseMapBin(source.readAsset(path));
			writeJson(join(out, "maps", `${name}.json`), {
				height: map.height,
				markerLayers: map.markerLayers,
				name,
				prefabs: map.prefabs,
				scripts: map.scripts,
				width: map.width,
				zoneNames: map.zoneNames,
				zones: zonePlacements(map),
			});
			writeFileSync(join(out, "maps", `${name}.png`), renderMapLayout(map));
			manifest.maps.push(name);
		} catch (error) {
			manifest.failures.push({ error: (error as Error).message, file: path });
		}
	}
}

/** App version: the first three parts of the content version (14.4.0.1 is 14.4.0). */
export const gameVersionOf = (contentVersion: string): string =>
	contentVersion.split(".").slice(0, 3).join(".");

export function readFingerprint(source: ApkSource): {
	version: string;
	sha: string;
} {
	const fingerprint = JSON.parse(
		text(source.readAsset("fingerprint.json"))
	) as {
		version?: string;
		sha?: string;
	};
	if (!fingerprint.version) {
		throw new Error("fingerprint.json has no version");
	}
	return { sha: fingerprint.sha ?? "", version: fingerprint.version };
}

/**
 * Extracts one game release from an APK, split APK folder or bundle into
 * `out`. `report` describes the game file when `input` is not that file
 * itself: the update job reads the APKs it verified, not the bundle again.
 */
export async function extractRelease(
	input: string,
	out: string,
	report?: InputReport
): Promise<ExtractManifest> {
	mkdirSync(out, { recursive: true });
	const source = await openApkSource(input, join(out, "_apks"));
	try {
		const fingerprint = readFingerprint(source);
		const manifest: ExtractManifest = {
			apks: [],
			contentSha: fingerprint.sha,
			contentVersion: fingerprint.version,
			events: [],
			extractedAt: new Date().toISOString(),
			failures: [],
			gameVersion: gameVersionOf(fingerprint.version),
			input: report ?? (await inputReport(input)),
			languages: [],
			maps: [],
			mapTilePixels: TILE_PIXELS,
			tables: [],
			worlds: [],
		};
		for (const apk of source.apks) {
			// biome-ignore lint/performance/noAwaitInLoops: each APK is hashed whole, one at a time
			manifest.apks.push(await reportApk(apk));
		}
		const context: Context = { manifest, out, source };
		extractTables(context);
		extractCosmetics(context);
		extractLocalization(context);
		manifest.worlds = copyJsonDir(context, WORLDS_DIR, "worlds");
		manifest.events = copyJsonDir(context, EVENTS_DIR, "events");
		extractMaps(context);
		writeJson(join(out, "manifest.json"), manifest);
		return manifest;
	} finally {
		source.close();
	}
}
