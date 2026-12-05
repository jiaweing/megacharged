import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { basename, extname, join } from "node:path";

import { ZipFile } from "./zip";

/** Archives that hold several split APKs. */
export const BUNDLE_EXTENSIONS = new Set([".apkm", ".xapk", ".apks"]);
const ASSET_PREFIX = "assets/";

export interface ApkFile {
	label: string;
	zip: ZipFile;
}

/**
 * The game files of one release: every APK of the bundle plus an index from
 * asset path (without the leading "assets/") to the APK that holds it.
 */
export class ApkSource {
	readonly apks: ApkFile[];
	private readonly assets = new Map<string, ZipFile>();

	constructor(apks: ApkFile[]) {
		this.apks = apks;
		for (const { zip } of apks) {
			for (const name of zip.entries.keys()) {
				if (name.startsWith(ASSET_PREFIX) && !name.endsWith("/")) {
					this.assets.set(name.slice(ASSET_PREFIX.length), zip);
				}
			}
		}
	}

	assetPaths(): string[] {
		return [...this.assets.keys()].sort();
	}

	hasAsset(path: string): boolean {
		return this.assets.has(path);
	}

	readAsset(path: string): Uint8Array {
		const zip = this.assets.get(path);
		if (!zip) {
			throw new Error(`asset ${path} is not in the APK set`);
		}
		return zip.read(`${ASSET_PREFIX}${path}`);
	}

	close(): void {
		for (const { zip } of this.apks) {
			zip.close();
		}
	}
}

/**
 * Opens an .apk, a directory of split APKs, or an APK bundle (.apkm, .xapk,
 * .apks). Bundles are unpacked once into `workDir` because their inner APKs
 * are compressed and need random access.
 */
export async function openApkSource(
	input: string,
	workDir: string
): Promise<ApkSource> {
	if (statSync(input).isDirectory()) {
		const names = readdirSync(input).filter((name) => name.endsWith(".apk"));
		return new ApkSource(
			names
				.sort()
				.map((name) => ({ label: name, zip: ZipFile.open(join(input, name)) }))
		);
	}
	if (!BUNDLE_EXTENSIONS.has(extname(input).toLowerCase())) {
		return new ApkSource([
			{ label: basename(input), zip: ZipFile.open(input) },
		]);
	}
	const bundle = ZipFile.open(input);
	mkdirSync(workDir, { recursive: true });
	const apks: ApkFile[] = [];
	try {
		for (const [name, entry] of bundle.entries) {
			if (!name.endsWith(".apk") || name.includes("/")) {
				continue;
			}
			const target = join(workDir, name);
			if (!(existsSync(target) && statSync(target).size === entry.size)) {
				// biome-ignore lint/performance/noAwaitInLoops: split APKs are hundreds of MB each; extracting one at a time bounds disk and memory use
				await bundle.extractTo(name, target);
			}
			apks.push({ label: name, zip: ZipFile.open(target) });
		}
	} finally {
		bundle.close();
	}
	return new ApkSource(apks.sort((a, b) => a.label.localeCompare(b.label)));
}
