import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { ApkSource } from "../src/apk-source";
import { COSMETICS_TABLE } from "../src/cosmetics";
import { ASSET_LIST } from "../src/models/asset-ids";
import { modelIo } from "../src/models/convert";
import { alignGlb } from "../src/models/glb";
import type { ModelManifest } from "../src/models/manifest";
import { OUTFIT_IDLE, wantedModels } from "../src/models/wanted";
import { entry, writeExtract } from "./import-fixtures";

/*
 * Outfits that stood folded in half: one that took the idle clip of a creature
 * named like it, and rigs that list a joint twice in one skin. Made-up rows
 * and a made-up skin; the file names are those of 14.4.0.
 */

const ENGINEER = "w0012_engineer_outfit_basic_01_a";
const ENGINEER_IDLE = "sc3d/engineer_idle_a.glb";

/** A game with the Engineer and one of the Engineer's outfits. */
function game() {
	const data = writeExtract({
		english: { TID_ENGINEER: "Engineer", TID_OUTFIT: "Wrench Crew" },
		tables: {
			characters: [
				entry("Engineer", {
					CharacterType: "Friendly",
					GraphicsAsset: "sc3d/pf_engineer",
					TID: "TID_ENGINEER",
				}),
			],
		},
	});
	mkdirSync(join(data.dir, "tables"), { recursive: true });
	writeFileSync(
		join(data.dir, "tables", `${COSMETICS_TABLE}.json`),
		JSON.stringify([
			{
				name: `cos_${ENGINEER}`,
				rows: [
					{
						enabledForPlayers: true,
						GlobalId: 1,
						GraphicsAsset: `sc3d/pf_${ENGINEER}`,
						starterOutfitCode: 1,
						TID: "TID_OUTFIT",
					},
				],
			},
		])
	);
	return data;
}

/** Game files by name only: an asset list without rows, and no readable prefab. */
function apk(files: string[]): ApkSource {
	const db = new Database(":memory:");
	db.run(
		"CREATE TABLE meta(path TEXT, assetFilename TEXT, assetType TEXT, uuid TEXT)"
	);
	db.run("CREATE TABLE asset(path TEXT, data BLOB)");
	const list = db.serialize();
	db.close();
	return {
		hasAsset: (path: string) => files.includes(path),
		readAsset: (path: string) => {
			if (path === ASSET_LIST) {
				return list;
			}
			throw new Error(`no ${path}`);
		},
	} as unknown as ApkSource;
}

const emptyManifest = (): ModelManifest => ({
	characters: {},
	createdAt: "",
	failures: [],
	gameVersion: "1.0.0",
	models: {},
	tools: {},
	unresolved: [],
});

describe("the idle of an outfit", () => {
	const files = [
		`sc3d/${ENGINEER}_rig.glb`,
		"sc3d/engineer_rig.glb",
		ENGINEER_IDLE,
	];
	const idles = (names: string[]) => {
		const wanted = wantedModels(apk(names), game(), emptyManifest(), undefined);
		return {
			creature: wanted.get("engineer")?.idle,
			outfit: wanted.get(ENGINEER)?.idle,
		};
	};

	test("is the player's, not that of a creature with the same word in its name", () => {
		expect(idles([...files, OUTFIT_IDLE])).toEqual({
			creature: ENGINEER_IDLE,
			outfit: OUTFIT_IDLE,
		});
	});
});

/** A glb of a JSON chunk and a binary chunk. */
function glbOf(json: object, bin: Uint8Array): Uint8Array {
	const raw = new TextEncoder().encode(JSON.stringify(json));
	const text = new Uint8Array(Math.ceil(raw.length / 4) * 4).fill(0x20);
	text.set(raw);
	const glb = new Uint8Array(12 + 8 + text.length + 8 + bin.length);
	const view = new DataView(glb.buffer);
	const words = [0x46_54_6c_67, 2, glb.length, text.length, 0x4e_4f_53_4a];
	for (const [index, word] of words.entries()) {
		view.setUint32(index * 4, word, true);
	}
	glb.set(text, 20);
	view.setUint32(20 + text.length, bin.length, true);
	view.setUint32(24 + text.length, 0x00_4e_49_42, true);
	glb.set(bin, 28 + text.length);
	return glb;
}

/** A bind matrix that moves by `x`. */
const bind = (x: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];

describe("alignGlb", () => {
	test("a joint listed twice in a skin keeps both places, each with its own bind pose", async () => {
		const bin = new Uint8Array(
			new Float32Array([...bind(1), ...bind(2), ...bind(3)]).buffer
		);
		const glb = glbOf(
			{
				accessors: [
					{ bufferView: 0, componentType: 5126, count: 3, type: "MAT4" },
				],
				asset: { version: "2.0" },
				buffers: [{ byteLength: bin.length }],
				bufferViews: [{ buffer: 0, byteLength: bin.length }],
				nodes: [{ children: [1], name: "hip" }, { name: "hand" }],
				scenes: [{ nodes: [0] }],
				skins: [{ inverseBindMatrices: 0, joints: [0, 0, 1] }],
			},
			bin
		);
		const doc = await (await modelIo()).readBinary(alignGlb(glb));
		const [skin] = doc.getRoot().listSkins();
		const joints = skin?.listJoints() ?? [];
		expect(joints.map((joint) => joint.getName())).toEqual([
			"hip",
			"hip_twin_2",
			"hand",
		]);
		// The twin moves with the joint and adds no move of its own.
		expect(joints[1]?.getParentNode()).toBe(joints[0] ?? null);
		expect([...(joints[1]?.getMatrix() ?? [])]).toEqual(bind(0));
		const binds = [...(skin?.getInverseBindMatrices()?.getArray() ?? [])];
		expect(binds.filter((_, index) => index % 16 === 12)).toEqual([1, 2, 3]);
	});
});
