import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";

import type { ApkSource } from "../src/apk-source";
import {
	ANIMATION_SET_ASSET,
	ASSET_LIST,
	IDLE_TYPE,
	plainId,
	RIG_ASSET,
	readAssetIds,
	readSetIdles,
} from "../src/models/asset-ids";
import type { ModelManifest } from "../src/models/manifest";
import { wantedModels } from "../src/models/wanted";
import { entry, writeExtract } from "./import-fixtures";

/*
 * Fifteen creatures stood still: their clips are named for another creature of
 * the same skeleton, which no rule of names finds. The prefab names an
 * animation set, and the set names the clip. Everything here is made up.
 */

const uuid = (n: number): string =>
	`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const id = (n: number): string => plainId(uuid(n)) as string;

const RIG = 1;
const CLIP = 2;
const OTHER_CLIP = 3;
const SET = 10;
const WALK_TYPE = uuid(99);

interface Asset {
	data?: string | Uint8Array;
	n: number;
	path: string;
	type: string;
}

const glb = (n: number, name: string): Asset => ({
	n,
	path: `sc3d/${name}.glb`,
	type: RIG_ASSET,
});

const setOf = (n: number, data: string | Uint8Array): Asset => ({
	data,
	n,
	path: `animations/set_${n}.json`,
	type: ANIMATION_SET_ASSET,
});

/** One variant per entry, each with the clips of its segments. */
const type = (kind: string, ...variants: number[][]) => ({
	UUID: kind,
	variants: variants.map((clips) => ({
		segmentTracks: clips.map((clip) => ({ glb: uuid(clip) })),
		weight: 10,
	})),
});

const json = (...animationTypes: object[]): string =>
	JSON.stringify({ animationTypes });

/** An assets.scdb with these assets. */
function assetList(assets: Asset[]): Uint8Array {
	const db = new Database(":memory:");
	db.run(
		"CREATE TABLE meta(path TEXT, assetFilename TEXT, assetType TEXT, uuid TEXT)"
	);
	db.run("CREATE TABLE asset(path TEXT, data BLOB)");
	for (const { data, n, path, type: assetType } of assets) {
		db.run("INSERT INTO meta VALUES (?, ?, ?, ?)", [
			path,
			path,
			assetType,
			uuid(n),
		]);
		if (data !== undefined) {
			db.run("INSERT INTO asset VALUES (?, ?)", [path, data]);
		}
	}
	const out = db.serialize();
	db.close();
	return out;
}

describe("the idle of an animation set", () => {
	const clips = [glb(CLIP, "stoker_idle_a"), glb(OTHER_CLIP, "stoker_walk")];
	const idleOf = (data: string | Uint8Array): string | undefined => {
		const list = assetList([...clips, setOf(SET, data)]);
		return readSetIdles(list, readAssetIds(list)).get(id(SET));
	};

	test("is the clip of its idle type, not of another type", () => {
		const set = json(type(WALK_TYPE, [OTHER_CLIP]), type(IDLE_TYPE, [CLIP]));
		expect(idleOf(set)).toBe("sc3d/stoker_idle_a.glb");
		expect(idleOf(new TextEncoder().encode(set))).toBe(
			"sc3d/stoker_idle_a.glb"
		);
	});

	test("is the first clip of the first variant that has one", () => {
		expect(idleOf(json(type(IDLE_TYPE, [], [CLIP], [OTHER_CLIP])))).toBe(
			"sc3d/stoker_idle_a.glb"
		);
	});

	test("is none for a set without an idle, an unknown clip or a set that does not read", () => {
		expect(idleOf(json(type(WALK_TYPE, [CLIP])))).toBeUndefined();
		expect(idleOf(json(type(IDLE_TYPE)))).toBeUndefined();
		expect(idleOf(json(type(IDLE_TYPE, [77])))).toBeUndefined();
		expect(idleOf("{")).toBeUndefined();
		expect(idleOf("[]")).toBeUndefined();
	});
});

describe("the idle of a creature", () => {
	const NAMED = "sc3d/big_stoker_idle_a.glb";

	/** The bytes of an id, as a prefab holds it. */
	const idBytes = (n: number): number[] => [...Buffer.from(id(n), "hex")];

	/** A prefab that draws the rig and names the set, with no materials. */
	const prefab = new Uint8Array([
		0xba,
		0x2e,
		0x02,
		...idBytes(RIG),
		0,
		...idBytes(SET),
	]);

	/** The idle picked for the Big Stoker in a game with these files. */
	const idleWith = (files: string[]): string | undefined => {
		const list = assetList([
			glb(RIG, "big_stoker_rig"),
			glb(CLIP, "stoker_idle_a"),
			setOf(SET, json(type(IDLE_TYPE, [CLIP]))),
		]);
		const assets: Record<string, Uint8Array> = {
			[ASSET_LIST]: list,
			"sc3d/pf_big_stoker.scene_bin": prefab,
		};
		const source = {
			hasAsset: (path: string) =>
				path === "sc3d/big_stoker_rig.glb" || files.includes(path),
			readAsset: (path: string) => {
				const bytes = assets[path];
				if (!bytes) {
					throw new Error(`no ${path}`);
				}
				return bytes;
			},
		} as unknown as ApkSource;
		const data = writeExtract({
			english: { TID_STOKER: "Big Stoker" },
			tables: {
				characters: [
					entry("BigStoker", {
						CharacterType: "Boss",
						GraphicsAsset: "sc3d/pf_big_stoker",
						TID: "TID_STOKER",
					}),
				],
			},
		});
		const manifest: ModelManifest = {
			characters: {},
			createdAt: "",
			failures: [],
			gameVersion: "1.0.0",
			models: {},
			tools: {},
			unresolved: [],
		};
		const wanted = wantedModels(source, data, manifest, undefined);
		expect(manifest.failures).toEqual([]);
		expect(wanted.get("big_stoker")?.rig).toBe("sc3d/big_stoker_rig.glb");
		return wanted.get("big_stoker")?.idle;
	};

	test("is its animation set's when no clip is named like it", () => {
		expect(idleWith(["sc3d/stoker_idle_a.glb"])).toBe("sc3d/stoker_idle_a.glb");
	});

	test("is the clip named like it when there is one", () => {
		expect(idleWith(["sc3d/stoker_idle_a.glb", NAMED])).toBe(NAMED);
	});

	test("is none when the game files lack the set's clip", () => {
		expect(idleWith([])).toBeUndefined();
	});
});
