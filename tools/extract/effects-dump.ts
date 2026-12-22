import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { openApkSource } from "./src/apk-source";
import { requireArgs } from "./src/args";
import { ExtractedData } from "./src/import/load";
import { dumpAssets } from "./src/models/asset-dump";
import { ASSET_LIST } from "./src/models/asset-ids";
import { gearPrefabs, PREFAB_EXT, skinPrefabs } from "./src/models/wanted";

/**
 * Writes the game assets that the weapon, gadget and weapon skin prefabs name
 * besides what the models step reads (asset-dump.ts): one folder per asset
 * type and an index.json. The files are the game's own: they stay out of git.
 */

const USAGE =
	"bun tools/extract/effects-dump.ts --apk <apk, apkm, xapk or folder of split apks> --data <folder written by run.ts> --out <folder outside the repo>";

const UNSAFE = /[^\w-]+/g;
const OPEN_BRACE = 0x7b;

const args = requireArgs(process.argv.slice(2), ["apk", "data", "out"], USAGE);
const out = resolve(args.out);
const data = new ExtractedData(resolve(args.data));
const source = await openApkSource(resolve(args.apk), join(data.dir, "_apks"));
try {
	const prefabs = new Map<string, Uint8Array>();
	for (const asset of [
		...gearPrefabs(data).values(),
		...skinPrefabs(data).values(),
	]) {
		const path = `${asset}${PREFAB_EXT}`;
		if (source.hasAsset(path)) {
			prefabs.set(path, source.readAsset(path));
		}
	}
	const assets = dumpAssets(source.readAsset(ASSET_LIST), prefabs);
	const counts = new Map<string, number>();
	const index: Record<string, unknown> = {};
	for (const [id, { data: bytes, ...about }] of assets) {
		counts.set(about.type, (counts.get(about.type) ?? 0) + 1);
		index[id] = { ...about, bytes: bytes?.length ?? 0 };
		if (bytes) {
			const dir = join(out, about.type.replace(UNSAFE, "_") || "no-type");
			mkdirSync(dir, { recursive: true });
			const extension = bytes[0] === OPEN_BRACE ? "json" : "bin";
			writeFileSync(join(dir, `${id}.${extension}`), bytes);
		}
	}
	mkdirSync(out, { recursive: true });
	writeFileSync(join(out, "index.json"), JSON.stringify(index, null, "\t"));
	process.stdout.write(
		[
			`${prefabs.size} prefabs lead to ${assets.size} assets`,
			...[...counts].map(([type, count]) => `${type}: ${count}`),
			"",
		].join("\n")
	);
} finally {
	source.close();
}
