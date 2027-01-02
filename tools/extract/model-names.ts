import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { openApkSource } from "./src/apk-source";
import { requireArgs } from "./src/args";
import {
	ANIMATION_SET_ASSET,
	ASSET_LIST,
	checkTable,
	idKind,
	openList,
	readAssetIds,
} from "./src/models/asset-ids";
import { readPrefab } from "./src/models/prefab";
import { PREFAB_EXT } from "./src/models/wanted";

/**
 * Lists how the game names its models, to find out why a creature has no
 * idle clip or an outfit no model: every file name, the rigs, texture graphs
 * and animation sets by id, what each animation set plays, and what each
 * prefab names. Run it only on a game file that passed the signature check.
 * The lists are the game's own: they stay out of git.
 */

const USAGE =
	"bun tools/extract/model-names.ts --apk <checked apk, apkm, xapk or folder of split apks> --work <folder for the unpacked apks> --out <folder outside the repo>";

const args = requireArgs(process.argv.slice(2), ["apk", "work", "out"], USAGE);
const out = resolve(args.out);
mkdirSync(out, { recursive: true });

const write = (name: string, lines: string[]): void => {
	writeFileSync(join(out, name), `${lines.join("\n")}\n`);
	process.stdout.write(`${name}: ${lines.length}\n`);
};

const textOf = (data: unknown): string =>
	data instanceof Uint8Array ? new TextDecoder().decode(data) : String(data);

/** One prefab as a line: what it names, or why it does not read. */
const prefabLine = (path: string, read: () => unknown): string => {
	try {
		return JSON.stringify({ path, prefab: read() });
	} catch (error) {
		return JSON.stringify({ error: (error as Error).message, path });
	}
};

const source = await openApkSource(resolve(args.apk), resolve(args.work));
try {
	const paths = source.assetPaths();
	write("files.txt", paths);

	const list = source.readAsset(ASSET_LIST);
	const ids = readAssetIds(list);
	write(
		"ids.jsonl",
		[...ids].map(([id, asset]) => JSON.stringify({ id, ...asset }))
	);

	const db = openList(list);
	try {
		checkTable(db, "meta", ["assetFilename", "assetType", "path", "uuid"]);
		checkTable(db, "asset", ["data", "path"]);
		const sets = db
			.query(
				"SELECT meta.uuid AS uuid, meta.assetFilename AS file, asset.data AS data FROM meta JOIN asset ON asset.path = meta.path WHERE meta.assetType = ?"
			)
			.all(ANIMATION_SET_ASSET) as Record<"data" | "file" | "uuid", unknown>[];
		write(
			"sets.jsonl",
			sets.map(({ data, file, uuid }) =>
				JSON.stringify({ file, set: textOf(data), uuid })
			)
		);
	} finally {
		db.close();
	}

	const kindOf = idKind(ids);
	write(
		"prefabs.jsonl",
		paths
			.filter((path) => path.endsWith(PREFAB_EXT) && path.includes("/pf_"))
			.map((path) =>
				prefabLine(path, () => readPrefab(source.readAsset(path), kindOf))
			)
	);
} finally {
	source.close();
}
