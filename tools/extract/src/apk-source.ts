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
 * Limits on what a bundle may unpack to. The sizes in a bundle are claims of
 * a downloaded file: the 14.4.0 bundle holds three APKs of 3.9 GB together,
 * its asset pack alone 3.86 GB.
 */
export interface BundleLimits {
	/** Largest single inner APK. */
	maxApkBytes?: number;
	/** Largest total of all inner APKs. */
	maxTotalBytes?: number;
}

const GB = 1024 ** 3;
export const MAX_APK_BYTES = 6 * GB;
export const MAX_BUNDLE_APKS_BYTES = 8 * GB;

const isInnerApk = (name: string): boolean =>
	name.endsWith(".apk") && !name.includes("/");

/**
 * Opens an .apk, a directory of split APKs, or an APK bundle (.apkm, .xapk,
 * .apks). Bundles are unpacked once into `workDir` because their inner APKs
 * are compressed and need random access. An inner APK over the limits is
 * refused before anything is unpacked, and no APK is written longer than
 * the bundle's directory says.
 */
export async function openApkSource(
	input: string,
	workDir: string,
	limits: BundleLimits = {}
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
	const { maxApkBytes = MAX_APK_BYTES, maxTotalBytes = MAX_BUNDLE_APKS_BYTES } =
		limits;
	const bundle = ZipFile.open(input);
	const apks: ApkFile[] = [];
	try {
		const inner = [...bundle.entries].filter(([name]) => isInnerApk(name));
		const total = inner.reduce((sum, [, entry]) => sum + entry.size, 0);
		if (total > maxTotalBytes) {
			throw new Error(
				`the APKs of ${basename(input)} unpack to ${total} bytes, over the limit of ${maxTotalBytes}`
			);
		}
		for (const [name, entry] of inner) {
			if (entry.size > maxApkBytes) {
				throw new Error(
					`${name} in ${basename(input)} is ${entry.size} bytes, over the limit of ${maxApkBytes}`
				);
			}
		}
		mkdirSync(workDir, { recursive: true });
		for (const [name, entry] of inner) {
			const target = join(workDir, name);
			if (!(existsSync(target) && statSync(target).size === entry.size)) {
				// biome-ignore lint/performance/noAwaitInLoops: split APKs are hundreds of MB each; extracting one at a time bounds disk and memory use
				await bundle.extractTo(name, target, maxApkBytes);
			}
			apks.push({ label: name, zip: ZipFile.open(target) });
		}
	} catch (error) {
		for (const { zip } of apks) {
			zip.close();
		}
		throw error;
	} finally {
		bundle.close();
	}
	return new ApkSource(apks.sort((a, b) => a.label.localeCompare(b.label)));
}
